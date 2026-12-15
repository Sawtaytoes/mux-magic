import { vol } from "memfs"
import {
  defer,
  EMPTY,
  firstValueFrom,
  NEVER,
  of,
} from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import type { Track } from "../tools/getMkvInfo.js"

// This test exercises the real replaceFlacWithPcmAudioMkvMerge, so it
// is unmocked here to override the global auto-mock from
// vitest.setup.ts. runFfmpeg and runMkvMerge stay auto-mocked.
vi.unmock("./replaceFlacWithPcmAudioMkvMerge.js")

// The real unlink, wrapped so the test can count the removals.
vi.mock(
  "../tools/guardedFileWrites.js",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../tools/guardedFileWrites.js")
      >()
    return { ...actual, unlink: vi.fn(actual.unlink) }
  },
)

const { unlink } = await import(
  "../tools/guardedFileWrites.js"
)

const { runFfmpeg } = await import("./runFfmpeg.js")
const { runMkvMerge } = await import("./runMkvMerge.js")
const {
  getPcmTrackFilePath,
  replaceFlacWithPcmAudioMkvMerge,
} = await import("./replaceFlacWithPcmAudioMkvMerge.js")

const tracks = [
  {
    codec: "HEVC",
    id: 0,
    properties: { codec_id: "V_MPEGH/ISO/HEVC" },
    type: "video",
  },
  {
    codec: "FLAC",
    id: 1,
    properties: { codec_id: "A_FLAC", language: "eng" },
    type: "audio",
  },
] as unknown as Track[]

describe(replaceFlacWithPcmAudioMkvMerge.name, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vol.reset()
  })

  const flacTracks = [
    {
      audioTrackIndex: 0,
      bitDepth: "24",
      trackId: 1,
    },
  ]

  // Writes the PCM file the way ffmpeg would, so the test can see
  // whether it is removed.
  const mockFfmpegWritingPcmFile = () => {
    vi.mocked(runFfmpeg).mockImplementation(
      ({ outputFilePath }) =>
        defer(async () => {
          vol.writeFileSync(outputFilePath, "pcm")
          return outputFilePath
        }),
    )
  }

  test("converts the FLAC track with ffmpeg and muxes with mkvmerge", async () => {
    vi.mocked(runFfmpeg).mockReturnValue(
      of("/media/AUDIO-CONVERTED/feature.pcm-track-1.mka"),
    )
    vi.mocked(runMkvMerge).mockReturnValue(
      of("/media/AUDIO-CONVERTED/feature.mkv"),
    )

    expect(
      await firstValueFrom(
        replaceFlacWithPcmAudioMkvMerge({
          filePath: "/media/feature.mkv",
          flacTracks: [
            {
              audioTrackIndex: 0,
              bitDepth: "24",
              trackId: 1,
            },
          ],
          outputFolderName: "AUDIO-CONVERTED",
          tracks,
        }),
      ),
    ).toBe("/media/AUDIO-CONVERTED/feature.mkv")

    expect(vi.mocked(runFfmpeg)).toHaveBeenCalledWith({
      args: [
        "-copyts",
        "-map",
        "0:a:0",
        "-c:a",
        "pcm_s24le",
        "-map_chapters",
        "-1",
        "-map_metadata",
        "-1",
      ],
      inputFilePaths: ["/media/feature.mkv"],
      outputFilePath:
        "/media/AUDIO-CONVERTED/feature.pcm-track-1.mka",
    })
    expect(
      vi
        .mocked(runMkvMerge)
        .mock.calls[0][0].args.slice(0, 3),
    ).toEqual([
      "--audio-tracks",
      "!1",
      "/media/feature.mkv",
    ])
  })

  test("fails, and never muxes, when ffmpeg could not convert a track", async () => {
    vi.mocked(runFfmpeg).mockReturnValue(EMPTY)

    await expect(
      firstValueFrom(
        replaceFlacWithPcmAudioMkvMerge({
          filePath: "/media/feature.mkv",
          flacTracks: [
            {
              audioTrackIndex: 0,
              bitDepth: "24",
              trackId: 1,
            },
          ],
          outputFolderName: "AUDIO-CONVERTED",
          tracks,
        }),
      ),
    ).rejects.toThrow(
      "ffmpeg could not convert FLAC audio track 0",
    )
    expect(vi.mocked(runMkvMerge)).not.toHaveBeenCalled()
  })

  test("removes the PCM file before it emits the output path", async () => {
    vol.mkdirSync("/media/AUDIO-CONVERTED", {
      recursive: true,
    })
    mockFfmpegWritingPcmFile()
    vi.mocked(runMkvMerge).mockReturnValue(
      of("/media/AUDIO-CONVERTED/feature.mkv"),
    )

    await firstValueFrom(
      replaceFlacWithPcmAudioMkvMerge({
        filePath: "/media/feature.mkv",
        flacTracks,
        outputFolderName: "AUDIO-CONVERTED",
        tracks,
      }),
    )

    expect(
      vol.existsSync(
        "/media/AUDIO-CONVERTED/feature.pcm-track-1.mka",
      ),
    ).toBe(false)

    // Let any detached cleanup run, then check it removed the file once.
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
    expect(vi.mocked(unlink)).toHaveBeenCalledTimes(1)
  })

  test("removes the PCM files when the job is canceled", async () => {
    vol.mkdirSync("/media/AUDIO-CONVERTED", {
      recursive: true,
    })
    mockFfmpegWritingPcmFile()
    vi.mocked(runMkvMerge).mockReturnValue(NEVER)

    const subscription = replaceFlacWithPcmAudioMkvMerge({
      filePath: "/media/feature.mkv",
      flacTracks,
      outputFolderName: "AUDIO-CONVERTED",
      tracks,
    }).subscribe()

    await vi.waitFor(() => {
      expect(vi.mocked(runMkvMerge)).toHaveBeenCalled()
    })
    subscription.unsubscribe()

    await vi.waitFor(() => {
      expect(
        vol.existsSync(
          "/media/AUDIO-CONVERTED/feature.pcm-track-1.mka",
        ),
      ).toBe(false)
    })
    expect(vi.mocked(unlink)).toHaveBeenCalledTimes(1)
  })

  test("fails, and removes the PCM file, when mkvmerge could not mux", async () => {
    vol.mkdirSync("/media/AUDIO-CONVERTED", {
      recursive: true,
    })
    mockFfmpegWritingPcmFile()
    vi.mocked(runMkvMerge).mockReturnValue(EMPTY)

    await expect(
      firstValueFrom(
        replaceFlacWithPcmAudioMkvMerge({
          filePath: "/media/feature.mkv",
          flacTracks,
          outputFolderName: "AUDIO-CONVERTED",
          tracks,
        }),
      ),
    ).rejects.toThrow(
      'mkvmerge could not mux the PCM audio into "/media/AUDIO-CONVERTED/feature.mkv"',
    )
    expect(
      vol.existsSync(
        "/media/AUDIO-CONVERTED/feature.pcm-track-1.mka",
      ),
    ).toBe(false)
  })
})

describe("getPcmTrackFilePath", () => {
  test("changes only the file name when a parent folder name has .mkv in it", () => {
    expect(
      getPcmTrackFilePath({
        filePath: "/media/Show.mkv.rips/feature.mkv",
        outputFolderName: "AUDIO-CONVERTED",
        trackId: 2,
      }),
    ).toBe(
      "/media/Show.mkv.rips/AUDIO-CONVERTED/feature.pcm-track-2.mka",
    )
  })
})

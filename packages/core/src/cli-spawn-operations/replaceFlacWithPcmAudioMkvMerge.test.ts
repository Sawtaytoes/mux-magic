import { EMPTY, firstValueFrom, of } from "rxjs"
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

const { runFfmpeg } = await import("./runFfmpeg.js")
const { runMkvMerge } = await import("./runMkvMerge.js")
const { replaceFlacWithPcmAudioMkvMerge } = await import(
  "./replaceFlacWithPcmAudioMkvMerge.js"
)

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
  })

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
})

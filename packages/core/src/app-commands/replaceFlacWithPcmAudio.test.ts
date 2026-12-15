import { vol } from "memfs"
import { firstValueFrom, of } from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import type { MediaInfo } from "../tools/getMediaInfo.js"
import type { MkvInfo, Track } from "../tools/getMkvInfo.js"
import { replaceFlacWithPcmAudio } from "./replaceFlacWithPcmAudio.js"

vi.mock("../tools/getMediaInfo.js", () => ({
  getMediaInfo: vi.fn(),
}))

vi.mock("../tools/getMkvInfo.js", () => ({
  getMkvInfo: vi.fn(),
}))

// The spawn operations are auto-mocked globally in vitest.setup.ts.
const { getMediaInfo } = await import(
  "../tools/getMediaInfo.js"
)
const { getMkvInfo } = await import(
  "../tools/getMkvInfo.js"
)
const { convertFlacToPcmAudio } = await import(
  "../cli-spawn-operations/convertFlacToPcmAudio.js"
)
const { replaceFlacWithPcmAudioMkvMerge } = await import(
  "../cli-spawn-operations/replaceFlacWithPcmAudioMkvMerge.js"
)
const { getBlockAdditionMappings } = await import(
  "../cli-spawn-operations/getBlockAdditionMappings.js"
)

const flacMediaInfo = {
  creatingLibrary: {
    name: "MediaInfoLib",
    url: "",
    version: "",
  },
  media: {
    "@ref": "/work/feature.mkv",
    track: [
      { "@type": "General" },
      { "@type": "Video" },
      { "@type": "Audio", BitDepth: "24", Format: "FLAC" },
    ],
  },
} as unknown as MediaInfo

const featureTracks = [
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

const dolbyVisionMappings = [
  {
    idType: 0x64766343,
    name: "dvcC",
    trackId: 0,
    trackType: "video",
  },
  {
    idType: 0x68766345,
    name: "hvcE",
    trackId: 0,
    trackType: "video",
  },
]

describe(replaceFlacWithPcmAudio.name, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vol.reset()
    vi.mocked(getMediaInfo).mockReturnValue(
      of(flacMediaInfo),
    )
    vi.mocked(getMkvInfo).mockReturnValue(
      of({ tracks: featureTracks } as unknown as MkvInfo),
    )
    vi.spyOn(console, "info").mockImplementation(() => {})
  })

  test("converts a Dolby Vision Matroska file with mkvmerge, never an ffmpeg remux, and checks hvcE survived", async () => {
    vol.fromJSON({ "/work/feature.mkv": "stream" })
    vi.mocked(
      replaceFlacWithPcmAudioMkvMerge,
    ).mockReturnValue(
      of("/work/AUDIO-CONVERTED/feature.mkv"),
    )
    vi.mocked(getBlockAdditionMappings).mockReturnValue(
      of(dolbyVisionMappings),
    )

    await firstValueFrom(
      replaceFlacWithPcmAudio({
        isRecursive: false,
        sourcePath: "/work",
      }),
    )

    expect(
      vi.mocked(replaceFlacWithPcmAudioMkvMerge),
    ).toHaveBeenCalledWith({
      filePath: "/work/feature.mkv",
      flacTracks: [
        { audioTrackIndex: 0, bitDepth: "24", trackId: 1 },
      ],
      outputFolderName: "AUDIO-CONVERTED",
      tracks: featureTracks,
    })
    expect(
      vi.mocked(convertFlacToPcmAudio),
    ).not.toHaveBeenCalled()
    expect(
      vi.mocked(getBlockAdditionMappings).mock.calls,
    ).toEqual([
      ["/work/feature.mkv"],
      ["/work/AUDIO-CONVERTED/feature.mkv"],
    ])
  })

  test("fails the file when the output lost hvcE", async () => {
    vol.fromJSON({ "/work/feature.mkv": "stream" })
    vi.mocked(
      replaceFlacWithPcmAudioMkvMerge,
    ).mockReturnValue(
      of("/work/AUDIO-CONVERTED/feature.mkv"),
    )
    vi.mocked(getBlockAdditionMappings).mockImplementation(
      (filePath) =>
        of(
          filePath === "/work/feature.mkv"
            ? dolbyVisionMappings
            : dolbyVisionMappings.slice(0, 1),
        ),
    )
    vi.spyOn(console, "error").mockImplementation(() => {})

    await expect(
      firstValueFrom(
        replaceFlacWithPcmAudio({
          isRecursive: false,
          sourcePath: "/work",
        }),
      ),
    ).rejects.toThrow(
      "lost Matroska block additions (hvcE)",
    )
  })

  test("keeps the ffmpeg remux for an MP4", async () => {
    vol.fromJSON({ "/work/feature.mp4": "stream" })
    vi.mocked(convertFlacToPcmAudio).mockReturnValue(
      of("/work/AUDIO-CONVERTED/feature.mp4"),
    )

    await firstValueFrom(
      replaceFlacWithPcmAudio({
        isRecursive: false,
        sourcePath: "/work",
      }),
    )

    expect(
      vi.mocked(convertFlacToPcmAudio),
    ).toHaveBeenCalledWith({
      audioTrackInfos: [
        { audioTrackIndex: 0, bitDepth: "24" },
      ],
      filePath: "/work/feature.mp4",
      outputFolderName: "AUDIO-CONVERTED",
    })
    expect(
      vi.mocked(replaceFlacWithPcmAudioMkvMerge),
    ).not.toHaveBeenCalled()
  })
})

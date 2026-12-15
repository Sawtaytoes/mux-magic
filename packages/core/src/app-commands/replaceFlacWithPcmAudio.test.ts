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
import { replaceFlacWithPcmAudio } from "./replaceFlacWithPcmAudio.js"

vi.mock("../tools/getMediaInfo.js", () => ({
  getMediaInfo: vi.fn(),
}))

// The spawn operations are auto-mocked globally in vitest.setup.ts.
const { getMediaInfo } = await import(
  "../tools/getMediaInfo.js"
)
const { convertFlacToPcmAudio } = await import(
  "../cli-spawn-operations/convertFlacToPcmAudio.js"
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

describe(replaceFlacWithPcmAudio.name, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vol.reset()
    vol.fromJSON({ "/work/feature.mkv": "stream" })
    vi.mocked(getMediaInfo).mockReturnValue(
      of(flacMediaInfo),
    )
    vi.mocked(convertFlacToPcmAudio).mockReturnValue(
      of("/work/AUDIO-CONVERTED/feature.mkv"),
    )
  })

  test("refuses a Dolby Vision file instead of remuxing it through ffmpeg", async () => {
    vi.mocked(getBlockAdditionMappings).mockReturnValue(
      of([
        {
          idType: 1685480259,
          name: "dvcC",
          trackId: 0,
          trackType: "video",
        },
        {
          idType: 1752589125,
          name: "hvcE",
          trackId: 0,
          trackType: "video",
        },
      ]),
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
      "it has Matroska block additions (dvcC, hvcE)",
    )
    expect(
      vi.mocked(convertFlacToPcmAudio),
    ).not.toHaveBeenCalled()
  })

  test("converts a file without block additions", async () => {
    vi.mocked(getBlockAdditionMappings).mockReturnValue(
      of([]),
    )
    vi.spyOn(console, "info").mockImplementation(() => {})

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
      filePath: "/work/feature.mkv",
      outputFolderName: "AUDIO-CONVERTED",
    })
  })
})

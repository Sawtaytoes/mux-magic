import { firstValueFrom, of } from "rxjs"
import { describe, expect, test, vi } from "vitest"

// This test exercises the real convertFlacToPcmAudio, so it is unmocked
// here to override the global auto-mock from vitest.setup.ts. runFfmpeg
// stays auto-mocked.
vi.unmock("./convertFlacToPcmAudio.js")

const { convertFlacToPcmAudio } = await import(
  "./convertFlacToPcmAudio.js"
)
const { runFfmpeg } = await import("./runFfmpeg.js")

describe(convertFlacToPcmAudio.name, () => {
  test("asks for a PCM encoder that ffmpeg has, for each FLAC track", async () => {
    vi.mocked(runFfmpeg).mockReturnValue(
      of("/media/AUDIO-CONVERTED/feature.mp4"),
    )

    await firstValueFrom(
      convertFlacToPcmAudio({
        audioTrackInfos: [
          { audioTrackIndex: 0, bitDepth: "20" },
          { audioTrackIndex: 2, bitDepth: "16" },
        ],
        filePath: "/media/feature.mp4",
      }),
    )

    expect(vi.mocked(runFfmpeg)).toHaveBeenCalledWith({
      args: [
        "-c",
        "copy",
        "-map",
        "0",
        "-c:a:0",
        "pcm_s24le",
        "-c:a:2",
        "pcm_s16le",
      ],
      inputFilePaths: ["/media/feature.mp4"],
      outputFilePath: "/media/AUDIO-CONVERTED/feature.mp4",
    })
  })
})

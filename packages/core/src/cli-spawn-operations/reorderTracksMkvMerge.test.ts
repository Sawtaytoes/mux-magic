import { EMPTY, firstValueFrom, of } from "rxjs"
import { describe, expect, test, vi } from "vitest"
import type {
  MkvTookNixTrackType,
  Track,
} from "../tools/getMkvInfo.js"

// This test exercises the real reorderTracksMkvMerge, so it is unmocked
// here to override the global auto-mock from vitest.setup.ts.
// runMkvMerge stays auto-mocked; the test reads the arguments it got.
vi.unmock("./reorderTracksMkvMerge.js")

const { runMkvMerge } = await import("./runMkvMerge.js")
const { runFfmpeg } = await import("./runFfmpeg.js")
const { reorderTracksMkvMerge } = await import(
  "./reorderTracksMkvMerge.js"
)

const makeTrack = ({
  id,
  type,
}: {
  id: number
  type: MkvTookNixTrackType
}): Track => ({
  codec: type,
  id,
  properties: {
    codec_id: type,
    codec_private_length: 0,
    isDefaultTrack: false,
    isEnabledTrack: true,
    isForcedTrack: false,
    language: "eng",
    num_index_entries: 0,
    number: id + 1,
    uid: id + 1,
  },
  type,
})

describe(reorderTracksMkvMerge.name, () => {
  test("remuxes a Dolby Vision file with mkvmerge, video first, and never ffmpeg", async () => {
    vi.mocked(runMkvMerge).mockReturnValue(
      of("/media/REORDERED-TRACKS/feature.mkv"),
    )

    const outputFilePath = await firstValueFrom(
      reorderTracksMkvMerge({
        audioTrackIndexes: [1, 0],
        filePath: "/media/feature.mkv",
        subtitlesTrackIndexes: [],
        tracks: [
          makeTrack({ id: 0, type: "audio" }),
          makeTrack({ id: 1, type: "audio" }),
          makeTrack({ id: 2, type: "video" }),
          makeTrack({ id: 3, type: "subtitles" }),
        ],
        videoTrackIndexes: [],
      }),
    )

    expect(outputFilePath).toBe(
      "/media/REORDERED-TRACKS/feature.mkv",
    )
    expect(vi.mocked(runMkvMerge)).toHaveBeenCalledWith({
      args: [
        "--audio-tracks",
        "1,0",
        "/media/feature.mkv",
        "--track-order",
        "0:2,0:1,0:0,0:3",
      ],
      outputFilePath: "/media/REORDERED-TRACKS/feature.mkv",
    })
    expect(vi.mocked(runFfmpeg)).not.toHaveBeenCalled()
  })

  test("fails when mkvmerge could not write the output", async () => {
    vi.mocked(runMkvMerge).mockReturnValue(EMPTY)

    await expect(
      firstValueFrom(
        reorderTracksMkvMerge({
          audioTrackIndexes: [],
          filePath: "/media/feature.mkv",
          subtitlesTrackIndexes: [],
          tracks: [makeTrack({ id: 0, type: "video" })],
          videoTrackIndexes: [],
        }),
      ),
    ).rejects.toThrow(
      'mkvmerge could not reorder the tracks of "/media/feature.mkv"',
    )
  })
})

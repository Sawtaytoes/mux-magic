import { captureConsoleMessage } from "@mux-magic/tools/test-helpers"
import { vol } from "memfs"
import { EMPTY, firstValueFrom, of, toArray } from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import type { MkvInfo, Track } from "../tools/getMkvInfo.js"
import { reorderTracks } from "./reorderTracks.js"

vi.mock("../tools/getMkvInfo.js", () => ({
  getMkvInfo: vi.fn(),
}))

// The spawn operations (reorderTracksFfmpeg, reorderTracksMkvMerge,
// getBlockAdditionMappings, setOnlyFirstTracksAsDefault) are auto-mocked
// globally in vitest.setup.ts. Import the already-mocked symbols directly.
const { getMkvInfo } = await import(
  "../tools/getMkvInfo.js"
)
const { reorderTracksFfmpeg } = await import(
  "../cli-spawn-operations/reorderTracksFfmpeg.js"
)
const { reorderTracksMkvMerge } = await import(
  "../cli-spawn-operations/reorderTracksMkvMerge.js"
)
const { getBlockAdditionMappings } = await import(
  "../cli-spawn-operations/getBlockAdditionMappings.js"
)
const { setOnlyFirstTracksAsDefault } = await import(
  "../cli-spawn-operations/setOnlyFirstTracksAsDefault.js"
)

const makeMkvInfoWithAudioTracks = (
  audioTrackCount: number,
): MkvInfo => ({
  attachments: [],
  chapters: [],
  container: {
    isRecognized: true,
    isSupported: true,
    properties: {
      container_type: 17,
      date_local: "",
      date_utc: "",
      duration: 0,
      is_providing_timestamps: true,
      muxing_application: "test",
      segment_uid: "00000000000000000000000000000000",
      title: "",
      writing_application: "test",
    },
    type: "Matroska",
  },
  errors: [],
  file_name: "/work/episode-01.mkv",
  global_tags: [],
  identification_format_version: 12,
  track_tags: [],
  tracks: Array.from(
    { length: audioTrackCount },
    (_, index) => ({
      codec: "AAC",
      id: index,
      properties: {
        codec_id: "A_AAC",
        codec_private_length: 0,
        isDefaultTrack: index === 0,
        isEnabledTrack: true,
        isForcedTrack: false,
        language: "und" as const,
        num_index_entries: 0,
        number: index + 1,
        uid: index + 1,
      },
      type: "audio" as const,
    }),
  ),
  warnings: [],
})

describe(reorderTracks.name, () => {
  beforeEach(() => {
    vol.fromJSON({
      "/work/episode-01.mkv": "stream",
    })
  })

  test("returns EMPTY when every track-index array is empty (no-op fast path)", async () =>
    captureConsoleMessage("info", async () => {
      const emissions = await firstValueFrom(
        reorderTracks({
          audioTrackIndexes: [],
          isRecursive: false,
          sourcePath: "/work",
          subtitlesTrackIndexes: [],
          videoTrackIndexes: [],
        }).pipe(toArray()),
      )
      expect(emissions).toEqual([])
    }))

  test("returns EMPTY when track-index arrays are nullish (defensive)", async () =>
    captureConsoleMessage("info", async () => {
      const emissions = await firstValueFrom(
        reorderTracks({
          // @ts-expect-error — defensive: callers from JS / loose schemas
          // could ship undefined; verify the guard handles it without crashing.
          audioTrackIndexes: undefined,
          isRecursive: false,
          sourcePath: "/work",
          // @ts-expect-error
          subtitlesTrackIndexes: undefined,
          // @ts-expect-error
          videoTrackIndexes: undefined,
        }).pipe(toArray()),
      )
      expect(emissions).toEqual([])
    }))

  describe("isSkipOnTrackMisalignment", () => {
    beforeEach(() => {
      vi.clearAllMocks()
      vol.fromJSON({ "/work/episode-01.mkv": "stream" })
      vi.mocked(getMkvInfo).mockReturnValue(
        of(makeMkvInfoWithAudioTracks(2)),
      )
      vi.mocked(reorderTracksMkvMerge).mockReturnValue(
        of("/work/REORDERED-TRACKS/episode-01.mkv"),
      )
      vi.mocked(getBlockAdditionMappings).mockReturnValue(
        of([]),
      )
      vi.mocked(
        setOnlyFirstTracksAsDefault,
      ).mockReturnValue(EMPTY)
    })

    test("skips file and logs warning when true and audio indexes exceed actual track count", async () => {
      const warnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined)

      const emissions = await firstValueFrom(
        reorderTracks({
          audioTrackIndexes: [0, 1, 2],
          isRecursive: false,
          isSkipOnTrackMisalignment: true,
          sourcePath: "/work",
          subtitlesTrackIndexes: [],
          videoTrackIndexes: [],
        }).pipe(toArray()),
      )

      expect(emissions).toEqual([])
      expect(
        vi.mocked(reorderTracksMkvMerge),
      ).not.toHaveBeenCalled()

      const warningText = warnSpy.mock.calls
        .flat()
        .join(" ")
      expect(warningText).toContain("track misalignment")
      expect(warningText).toContain("expected 3")
      expect(warningText).toContain("got 2")
    })

    test("throws with alignment guidance when false and audio indexes exceed actual track count", async () => {
      await expect(
        firstValueFrom(
          reorderTracks({
            audioTrackIndexes: [0, 1, 2],
            isRecursive: false,
            isSkipOnTrackMisalignment: false,
            sourcePath: "/work",
            subtitlesTrackIndexes: [],
            videoTrackIndexes: [],
          }).pipe(toArray()),
        ),
      ).rejects.toThrow(
        "tracks should align if the command was added correctly",
      )
    })
  })

  describe("Dolby Vision and other block additions", () => {
    const dolbyVisionMappings = [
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
    ]

    const audioMkvInfo = makeMkvInfoWithAudioTracks(2)

    // One video track (ID 0) and two audio tracks (IDs 1 and 2).
    const videoTrack: Track = {
      ...audioMkvInfo.tracks[0],
      codec: "HEVC/H.265/MPEG-H",
      id: 0,
      type: "video",
    }

    const dolbyVisionMkvInfo: MkvInfo = {
      ...audioMkvInfo,
      tracks: [videoTrack].concat(
        audioMkvInfo.tracks.map((track) => ({
          ...track,
          id: track.id + 1,
        })),
      ),
    }

    beforeEach(() => {
      vi.clearAllMocks()
      vi.mocked(getMkvInfo).mockReturnValue(
        of(dolbyVisionMkvInfo),
      )
      vi.mocked(
        setOnlyFirstTracksAsDefault,
      ).mockReturnValue(EMPTY)
    })

    test("reorders a Matroska file with mkvmerge, not ffmpeg, and checks the output kept dvcC and hvcE", async () => {
      vol.reset()
      vol.fromJSON({ "/work/feature.mkv": "stream" })
      vi.mocked(reorderTracksMkvMerge).mockReturnValue(
        of("/work/REORDERED-TRACKS/feature.mkv"),
      )
      vi.mocked(getBlockAdditionMappings).mockReturnValue(
        of(dolbyVisionMappings),
      )

      const emissions = await firstValueFrom(
        reorderTracks({
          audioTrackIndexes: [1, 0],
          isRecursive: false,
          sourcePath: "/work",
          subtitlesTrackIndexes: [],
          videoTrackIndexes: [],
        }).pipe(toArray()),
      )

      expect(emissions).toEqual([
        {
          outputFilePath:
            "/work/REORDERED-TRACKS/feature.mkv",
          sourceFilePath: "/work/feature.mkv",
        },
      ])
      expect(
        vi.mocked(reorderTracksMkvMerge),
      ).toHaveBeenCalledWith({
        audioTrackIndexes: [1, 0],
        filePath: "/work/feature.mkv",
        outputFolderName: "REORDERED-TRACKS",
        subtitlesTrackIndexes: [],
        tracks: dolbyVisionMkvInfo.tracks,
        videoTrackIndexes: [],
      })
      expect(
        vi.mocked(reorderTracksFfmpeg),
      ).not.toHaveBeenCalled()
      expect(
        vi.mocked(getBlockAdditionMappings).mock.calls,
      ).toEqual([
        ["/work/feature.mkv"],
        ["/work/REORDERED-TRACKS/feature.mkv"],
      ])
    })

    test("fails the file when the reordered output lost hvcE", async () => {
      vol.reset()
      vol.fromJSON({ "/work/feature.mkv": "stream" })
      vi.mocked(reorderTracksMkvMerge).mockReturnValue(
        of("/work/REORDERED-TRACKS/feature.mkv"),
      )
      vi.mocked(
        getBlockAdditionMappings,
      ).mockImplementation((filePath) =>
        of(
          filePath === "/work/feature.mkv"
            ? dolbyVisionMappings
            : dolbyVisionMappings.slice(0, 1),
        ),
      )

      await expect(
        firstValueFrom(
          reorderTracks({
            audioTrackIndexes: [1, 0],
            isRecursive: false,
            sourcePath: "/work",
            subtitlesTrackIndexes: [],
            videoTrackIndexes: [],
          }).pipe(toArray()),
        ),
      ).rejects.toThrow(
        "lost Matroska block additions (hvcE)",
      )
      expect(
        vi.mocked(setOnlyFirstTracksAsDefault),
      ).not.toHaveBeenCalled()
    })

    test("keeps ffmpeg for an MP4, which mkvmerge cannot write back", async () => {
      vol.reset()
      vol.fromJSON({ "/work/feature.mp4": "stream" })
      vi.mocked(reorderTracksFfmpeg).mockReturnValue(
        of("/work/REORDERED-TRACKS/feature.mp4"),
      )

      const emissions = await firstValueFrom(
        reorderTracks({
          audioTrackIndexes: [1, 0],
          isRecursive: false,
          sourcePath: "/work",
          subtitlesTrackIndexes: [],
          videoTrackIndexes: [],
        }).pipe(toArray()),
      )

      expect(emissions).toEqual([
        {
          outputFilePath:
            "/work/REORDERED-TRACKS/feature.mp4",
          sourceFilePath: "/work/feature.mp4",
        },
      ])
      expect(
        vi.mocked(reorderTracksMkvMerge),
      ).not.toHaveBeenCalled()
    })
  })
})

import { firstValueFrom, of, toArray } from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import type {
  MkvInfo,
  MkvTookNixTrackType,
  Track,
} from "../tools/getMkvInfo.js"

// This test exercises the real setOnlyFirstTracksAsDefault, so it is
// unmocked here to override the global auto-mock from vitest.setup.ts.
// runMkvPropEdit stays auto-mocked; the test reads the arguments it got.
vi.unmock("./setOnlyFirstTracksAsDefault.js")

vi.mock("../tools/getMkvInfo.js", () => ({
  getMkvInfo: vi.fn(),
}))

const { getMkvInfo } = await import(
  "../tools/getMkvInfo.js"
)
const { runMkvPropEdit } = await import(
  "./runMkvPropEdit.js"
)
const { setOnlyFirstTracksAsDefault } = await import(
  "./setOnlyFirstTracksAsDefault.js"
)

const makeTrack = ({
  isDefaultTrack,
  trackNumber,
  type,
}: {
  isDefaultTrack: boolean
  trackNumber: number
  type: MkvTookNixTrackType
}): Track => ({
  codec: "test",
  id: trackNumber - 1,
  properties: {
    codec_id: "test",
    codec_private_length: 0,
    isDefaultTrack,
    isEnabledTrack: true,
    isForcedTrack: false,
    language: "eng" as const,
    num_index_entries: 0,
    number: trackNumber,
    uid: trackNumber,
  },
  type,
})

const makeMkvInfo = (tracks: Track[]): MkvInfo => ({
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
  file_name: "/work/gallery.mkv",
  global_tags: [],
  identification_format_version: 12,
  track_tags: [],
  tracks,
  warnings: [],
})

const readEditedTrackSelectors = () =>
  vi
    .mocked(runMkvPropEdit)
    .mock.calls.flatMap(([{ args }]) =>
      args.filter((argument) =>
        argument.startsWith("track:"),
      ),
    )

describe(setOnlyFirstTracksAsDefault.name, () => {
  beforeEach(() => {
    vi.mocked(runMkvPropEdit).mockReset()
    vi.mocked(runMkvPropEdit).mockReturnValue(of(""))
  })

  test("edits only the video track of a file that has no audio", async () => {
    vi.mocked(getMkvInfo).mockReturnValue(
      of(
        makeMkvInfo([
          makeTrack({
            isDefaultTrack: false,
            trackNumber: 1,
            type: "video",
          }),
        ]),
      ),
    )

    await firstValueFrom(
      setOnlyFirstTracksAsDefault({
        filePath: "/work/gallery.mkv",
      }).pipe(toArray()),
    )

    expect(readEditedTrackSelectors()).toEqual(["track:v1"])
  })

  test("edits video, audio, and subtitles when the file has all three", async () => {
    vi.mocked(getMkvInfo).mockReturnValue(
      of(
        makeMkvInfo([
          makeTrack({
            isDefaultTrack: false,
            trackNumber: 1,
            type: "video",
          }),
          makeTrack({
            isDefaultTrack: true,
            trackNumber: 2,
            type: "audio",
          }),
          makeTrack({
            isDefaultTrack: true,
            trackNumber: 3,
            type: "audio",
          }),
          makeTrack({
            isDefaultTrack: false,
            trackNumber: 4,
            type: "subtitles",
          }),
        ]),
      ),
    )

    await firstValueFrom(
      setOnlyFirstTracksAsDefault({
        filePath: "/work/episode.mkv",
      }).pipe(toArray()),
    )

    expect(readEditedTrackSelectors()).toEqual([
      "track:@3",
      "track:v1",
      "track:a1",
      "track:s1",
    ])
  })

  test("runs no edit when every first track is already default", async () => {
    vi.mocked(getMkvInfo).mockReturnValue(
      of(
        makeMkvInfo([
          makeTrack({
            isDefaultTrack: true,
            trackNumber: 1,
            type: "video",
          }),
          makeTrack({
            isDefaultTrack: true,
            trackNumber: 2,
            type: "audio",
          }),
        ]),
      ),
    )

    await firstValueFrom(
      setOnlyFirstTracksAsDefault({
        filePath: "/work/episode.mkv",
      }).pipe(toArray()),
    )

    expect(runMkvPropEdit).not.toHaveBeenCalled()
  })
})

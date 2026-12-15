import { describe, expect, test } from "vitest"
import type {
  MkvTookNixTrackType,
  Track,
} from "./getMkvInfo.js"
import {
  buildReorderTracksFfmpegArgs,
  buildReorderTracksMkvMergeArgs,
  selectReorderedTracks,
} from "./reorderTracksArgs.js"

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

// The track layout of a Dolby Vision UHD disc rip: one video track, six
// audio tracks, and one subtitle track, in mkvmerge track-ID order.
const discRipTracks: Track[] = [
  makeTrack({ id: 0, type: "video" }),
  makeTrack({ id: 1, type: "audio" }),
  makeTrack({ id: 2, type: "audio" }),
  makeTrack({ id: 3, type: "audio" }),
  makeTrack({ id: 4, type: "audio" }),
  makeTrack({ id: 5, type: "audio" }),
  makeTrack({ id: 6, type: "audio" }),
  makeTrack({ id: 7, type: "subtitles" }),
]

// A file whose first track is audio, as MPEG-TS and some remuxes are.
const audioFirstTracks: Track[] = [
  makeTrack({ id: 0, type: "audio" }),
  makeTrack({ id: 1, type: "audio" }),
  makeTrack({ id: 2, type: "subtitles" }),
  makeTrack({ id: 3, type: "subtitles" }),
  makeTrack({ id: 4, type: "video" }),
]

describe(buildReorderTracksMkvMergeArgs.name, () => {
  test("reorders a Dolby Vision rip with mkvmerge track options, never ffmpeg mapping", () => {
    expect(
      buildReorderTracksMkvMergeArgs({
        audioTrackIndexes: [2, 0, 4],
        filePath: "/media/feature.mkv",
        subtitlesTrackIndexes: [],
        tracks: discRipTracks,
        videoTrackIndexes: [],
      }),
    ).toEqual([
      "--audio-tracks",
      "3,1,5",
      "/media/feature.mkv",
      "--track-order",
      "0:0,0:3,0:1,0:5,0:7",
    ])
  })

  test("puts video first even when only subtitles are reordered", () => {
    expect(
      buildReorderTracksMkvMergeArgs({
        audioTrackIndexes: [],
        filePath: "/media/feature.mkv",
        subtitlesTrackIndexes: [1, 0],
        tracks: audioFirstTracks,
        videoTrackIndexes: [],
      }),
    ).toEqual([
      "--subtitle-tracks",
      "3,2",
      "/media/feature.mkv",
      "--track-order",
      "0:4,0:0,0:1,0:3,0:2",
    ])
  })

  test("puts video first when video indexes are given too", () => {
    const args = buildReorderTracksMkvMergeArgs({
      audioTrackIndexes: [1, 0],
      filePath: "/media/feature.mkv",
      subtitlesTrackIndexes: [0, 1],
      tracks: audioFirstTracks,
      videoTrackIndexes: [0],
    })

    expect(args.at(-1)).toBe("0:4,0:1,0:0,0:2,0:3")
  })

  test("rejects an index listed twice", () => {
    expect(() =>
      buildReorderTracksMkvMergeArgs({
        audioTrackIndexes: [1, 1],
        filePath: "/media/feature.mkv",
        subtitlesTrackIndexes: [],
        tracks: discRipTracks,
        videoTrackIndexes: [],
      }),
    ).toThrow(
      "audio track index 1 is listed more than once",
    )
  })

  test("rejects an index past the last track of its type", () => {
    expect(() =>
      buildReorderTracksMkvMergeArgs({
        audioTrackIndexes: [],
        filePath: "/media/feature.mkv",
        subtitlesTrackIndexes: [1],
        tracks: discRipTracks,
        videoTrackIndexes: [],
      }),
    ).toThrow("subtitles track index 1 does not exist")
  })
})

describe(selectReorderedTracks.name, () => {
  test("returns the kept tracks in output order", () => {
    expect(
      selectReorderedTracks({
        audioTrackIndexes: [1],
        subtitlesTrackIndexes: [],
        tracks: audioFirstTracks,
        videoTrackIndexes: [],
      }).map(({ id }) => id),
    ).toEqual([4, 1, 2, 3])
  })
})

describe(buildReorderTracksFfmpegArgs.name, () => {
  test("maps video first, then audio, then subtitles", () => {
    expect(
      buildReorderTracksFfmpegArgs({
        audioTrackIndexes: [1, 0],
        subtitlesTrackIndexes: [1, 0],
        videoTrackIndexes: [0],
      }),
    ).toEqual([
      "-c",
      "copy",
      "-map",
      "0:v:0",
      "-map",
      "0:a:1",
      "-map",
      "0:a:0",
      "-map",
      "0:s:1",
      "-map",
      "0:s:0",
      "-map",
      "0:d?",
      "-map",
      "0:t?",
    ])
  })

  test("keeps every track of a type with no indexes, in its place", () => {
    expect(
      buildReorderTracksFfmpegArgs({
        audioTrackIndexes: [],
        subtitlesTrackIndexes: [1, 0],
        videoTrackIndexes: [],
      }),
    ).toEqual([
      "-c",
      "copy",
      "-map",
      "0:v?",
      "-map",
      "0:a?",
      "-map",
      "0:s:1",
      "-map",
      "0:s:0",
      "-map",
      "0:d?",
      "-map",
      "0:t?",
    ])
  })
})

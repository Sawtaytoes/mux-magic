import { describe, expect, test } from "vitest"
import type {
  MkvTookNixTrackType,
  Track,
} from "./getMkvInfo.js"
import {
  buildFlacTrackToPcmFfmpegArgs,
  buildReplaceFlacMkvMergeArgs,
  getPcmCodecName,
  selectFlacTracks,
} from "./replaceFlacWithPcmAudioArgs.js"

const makeTrack = ({
  codecId,
  id,
  properties = {},
  type,
}: {
  codecId: string
  id: number
  properties?: Partial<Track["properties"]> &
    Record<string, unknown>
  type: MkvTookNixTrackType
}): Track => ({
  codec: codecId,
  id,
  properties: {
    codec_id: codecId,
    codec_private_length: 0,
    isDefaultTrack: false,
    isEnabledTrack: true,
    isForcedTrack: false,
    language: "eng",
    num_index_entries: 0,
    number: id + 1,
    uid: id + 1,
    ...properties,
  },
  type,
})

// A Dolby Vision feature with a FLAC track, a DTS track, and a FLAC
// commentary track.
const featureTracks: Track[] = [
  makeTrack({
    codecId: "V_MPEGH/ISO/HEVC",
    id: 0,
    type: "video",
  }),
  makeTrack({
    codecId: "A_FLAC",
    id: 1,
    properties: {
      isDefaultTrack: true,
      language: "jpn",
      language_ietf: "ja",
      track_name: "Surround 5.1",
    },
    type: "audio",
  }),
  makeTrack({ codecId: "A_DTS", id: 2, type: "audio" }),
  makeTrack({
    codecId: "A_FLAC",
    id: 3,
    properties: {
      flag_commentary: true,
      track_name: "Commentary",
    },
    type: "audio",
  }),
  makeTrack({
    codecId: "S_HDMV/PGS",
    id: 4,
    type: "subtitles",
  }),
]

describe(selectFlacTracks.name, () => {
  test("pairs each FLAC track with its audio index and bit depth", () => {
    expect(
      selectFlacTracks({
        mediaInfoAudioTracks: [
          { BitDepth: "24", Format: "FLAC" },
          { BitDepth: "24", Format: "DTS" },
          { BitDepth: "16", Format: "FLAC" },
        ],
        tracks: featureTracks,
      }),
    ).toEqual([
      { audioTrackIndex: 0, bitDepth: "24", trackId: 1 },
      { audioTrackIndex: 2, bitDepth: "16", trackId: 3 },
    ])
  })

  test("refuses when mkvmerge and MediaInfo disagree about which track is FLAC", () => {
    expect(() =>
      selectFlacTracks({
        mediaInfoAudioTracks: [
          { BitDepth: "24", Format: "DTS" },
          { BitDepth: "24", Format: "FLAC" },
          { BitDepth: "16", Format: "FLAC" },
        ],
        tracks: featureTracks,
      }),
    ).toThrow("the FLAC tracks cannot be matched")
  })

  test("refuses when the two tools count different audio tracks", () => {
    expect(() =>
      selectFlacTracks({
        mediaInfoAudioTracks: [
          { BitDepth: "24", Format: "FLAC" },
        ],
        tracks: featureTracks,
      }),
    ).toThrow(
      "mkvmerge lists 3 audio tracks and MediaInfo lists 1",
    )
  })
})

describe(getPcmCodecName.name, () => {
  test.each([
    ["8", "pcm_s16le"],
    ["16", "pcm_s16le"],
    ["20", "pcm_s24le"],
    ["24", "pcm_s24le"],
    ["32", "pcm_s32le"],
  ])("keeps every bit of a %s-bit track as %s", (bitDepth, codecName) => {
    expect(getPcmCodecName(bitDepth)).toBe(codecName)
  })

  test.each([
    "",
    "0",
    "33",
    "24 / 24",
  ])('refuses a bit depth of "%s"', (bitDepth) => {
    expect(() => getPcmCodecName(bitDepth)).toThrow(
      `No PCM format holds a bit depth of "${bitDepth}".`,
    )
  })
})

describe(buildFlacTrackToPcmFfmpegArgs.name, () => {
  test("converts one audio track only, keeping its timestamps", () => {
    expect(
      buildFlacTrackToPcmFfmpegArgs({
        audioTrackIndex: 2,
        bitDepth: "24",
      }),
    ).toEqual([
      "-copyts",
      "-map",
      "0:a:2",
      "-c:a",
      "pcm_s24le",
      "-map_chapters",
      "-1",
      "-map_metadata",
      "-1",
    ])
  })

  test("asks for 24-bit PCM for a 20-bit track, because ffmpeg has no 20-bit PCM", () => {
    expect(
      buildFlacTrackToPcmFfmpegArgs({
        audioTrackIndex: 0,
        bitDepth: "20",
      }),
    ).toContain("pcm_s24le")
  })
})

describe(buildReplaceFlacMkvMergeArgs.name, () => {
  test("muxes with mkvmerge, puts each PCM track in its FLAC track's place, and copies its metadata", () => {
    expect(
      buildReplaceFlacMkvMergeArgs({
        filePath: "/media/feature.mkv",
        pcmTracks: [
          {
            pcmFilePath: "/media/out/track-1.mka",
            trackId: 1,
          },
          {
            pcmFilePath: "/media/out/track-3.mka",
            trackId: 3,
          },
        ],
        tracks: featureTracks,
      }),
    ).toEqual([
      "--audio-tracks",
      "!1,3",
      "/media/feature.mkv",
      "--language",
      "0:ja",
      "--track-name",
      "0:Surround 5.1",
      "--default-track-flag",
      "0:1",
      "--forced-display-flag",
      "0:0",
      "--track-enabled-flag",
      "0:1",
      "--commentary-flag",
      "0:0",
      "--hearing-impaired-flag",
      "0:0",
      "--visual-impaired-flag",
      "0:0",
      "--original-flag",
      "0:0",
      "--text-descriptions-flag",
      "0:0",
      "--no-chapters",
      "--no-global-tags",
      "--no-track-tags",
      "--no-attachments",
      "/media/out/track-1.mka",
      "--language",
      "0:eng",
      "--track-name",
      "0:Commentary",
      "--default-track-flag",
      "0:0",
      "--forced-display-flag",
      "0:0",
      "--track-enabled-flag",
      "0:1",
      "--commentary-flag",
      "0:1",
      "--hearing-impaired-flag",
      "0:0",
      "--visual-impaired-flag",
      "0:0",
      "--original-flag",
      "0:0",
      "--text-descriptions-flag",
      "0:0",
      "--no-chapters",
      "--no-global-tags",
      "--no-track-tags",
      "--no-attachments",
      "/media/out/track-3.mka",
      "--track-order",
      "0:0,1:0,0:2,2:0,0:4",
    ])
  })

  test("copies the file unchanged when it has no FLAC track", () => {
    expect(
      buildReplaceFlacMkvMergeArgs({
        filePath: "/media/feature.mkv",
        pcmTracks: [],
        tracks: featureTracks,
      }),
    ).toEqual([
      "/media/feature.mkv",
      "--track-order",
      "0:0,0:1,0:2,0:3,0:4",
    ])
  })
})

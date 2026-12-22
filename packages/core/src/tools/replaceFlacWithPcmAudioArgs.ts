import type { Track } from "./getMkvInfo.js"

// replaceFlacWithPcmAudio on a Matroska file converts only the FLAC
// audio with ffmpeg, one PCM file per track, and then muxes the file
// back together with mkvmerge. A whole-file ffmpeg remux drops the Dolby
// Vision `hvcE` block addition; mkvmerge keeps every track header.

export type FlacTrack = {
  // The track's position among the audio tracks, as ffmpeg's `0:a:N`.
  audioTrackIndex: number
  bitDepth: string
  // The mkvmerge track ID.
  trackId: number
}

export type MediaInfoAudioTrack = {
  BitDepth?: string
  Format: string
}

// Pairs mkvmerge's audio tracks with MediaInfo's, which list the same
// tracks in the same file order, and returns the FLAC ones with the bit
// depth MediaInfo reports. Throws when the two tools disagree, rather
// than convert the wrong track.
export const selectFlacTracks = ({
  mediaInfoAudioTracks,
  tracks,
}: {
  mediaInfoAudioTracks: MediaInfoAudioTrack[]
  tracks: Track[]
}): FlacTrack[] => {
  const audioTracks = tracks.filter(
    ({ type }) => type === "audio",
  )

  if (audioTracks.length !== mediaInfoAudioTracks.length) {
    throw new Error(
      `mkvmerge lists ${audioTracks.length} audio tracks and MediaInfo lists ${mediaInfoAudioTracks.length}; the FLAC tracks cannot be matched.`,
    )
  }

  return audioTracks.flatMap((track, audioTrackIndex) => {
    const mediaInfoTrack =
      mediaInfoAudioTracks[audioTrackIndex]
    const isMkvMergeFlac =
      track.properties.codec_id === "A_FLAC"
    const isMediaInfoFlac = mediaInfoTrack.Format === "FLAC"

    if (isMkvMergeFlac !== isMediaInfoFlac) {
      throw new Error(
        `Audio track ${audioTrackIndex} is ${track.properties.codec_id} to mkvmerge and ${mediaInfoTrack.Format} to MediaInfo; the FLAC tracks cannot be matched.`,
      )
    }

    if (!isMkvMergeFlac) {
      return []
    }

    if (!mediaInfoTrack.BitDepth) {
      throw new Error(
        `FLAC audio track ${audioTrackIndex} has no bit depth.`,
      )
    }

    return [
      {
        audioTrackIndex,
        bitDepth: mediaInfoTrack.BitDepth,
        trackId: track.id,
      },
    ]
  })
}

// The bit depths of the ffmpeg PCM encoders a FLAC track can need.
const pcmBitDepths = [16, 24, 32]

// FLAC stores any bit depth from 4 to 32, and PCM does not: ffmpeg has no
// `pcm_s20le`. Picks the smallest PCM format that holds every bit.
export const getPcmCodecName = (bitDepth: string) => {
  const pcmBitDepth = /^[1-9]\d*$/u.test(bitDepth)
    ? pcmBitDepths.find(
        (candidateBitDepth) =>
          candidateBitDepth >= Number(bitDepth),
      )
    : undefined

  if (pcmBitDepth === undefined) {
    throw new Error(
      `No PCM format holds a bit depth of "${bitDepth}".`,
    )
  }

  return `pcm_s${pcmBitDepth}le`
}

// Writes one FLAC track as PCM, with every bit kept, into a file of
// its own. `-copyts` keeps the track's own start time; without it,
// ffmpeg shifts the standalone file to the input's start time and the
// muxed track plays early (8 ms on a test file). Chapters and tags stay
// behind; mkvmerge takes them from the source.
export const buildFlacTrackToPcmFfmpegArgs = ({
  audioTrackIndex,
  bitDepth,
}: Pick<FlacTrack, "audioTrackIndex" | "bitDepth">) => [
  "-copyts",
  "-map",
  `0:a:${audioTrackIndex}`,
  "-c:a",
  getPcmCodecName(bitDepth),
  "-map_chapters",
  "-1",
  "-map_metadata",
  "-1",
]

type TrackFlagProperties = {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- mkvmerge --identify field name
  flag_commentary?: boolean
  // eslint-disable-next-line @typescript-eslint/naming-convention -- mkvmerge --identify field name
  flag_hearing_impaired?: boolean
  // eslint-disable-next-line @typescript-eslint/naming-convention -- mkvmerge --identify field name
  flag_original?: boolean
  // eslint-disable-next-line @typescript-eslint/naming-convention -- mkvmerge --identify field name
  flag_text_descriptions?: boolean
  // eslint-disable-next-line @typescript-eslint/naming-convention -- mkvmerge --identify field name
  flag_visual_impaired?: boolean
  language_ietf?: string
}

const getBooleanFlag = (isSet: boolean | undefined) =>
  isSet ? "1" : "0"

// Copies a source track's language, name, and flags onto track 0 of the
// PCM file that replaces it.
const buildReplacementTrackOptions = (track: Track) => {
  const properties =
    track.properties as Track["properties"] &
      TrackFlagProperties

  const flagOptions: Array<[string, boolean | undefined]> =
    [
      ["--default-track-flag", properties.isDefaultTrack],
      ["--forced-display-flag", properties.isForcedTrack],
      // A track with no enabled flag is enabled.
      [
        "--track-enabled-flag",
        properties.isEnabledTrack !== false,
      ],
      ["--commentary-flag", properties.flag_commentary],
      [
        "--hearing-impaired-flag",
        properties.flag_hearing_impaired,
      ],
      [
        "--visual-impaired-flag",
        properties.flag_visual_impaired,
      ],
      ["--original-flag", properties.flag_original],
      [
        "--text-descriptions-flag",
        properties.flag_text_descriptions,
      ],
    ]

  return [
    "--language",
    `0:${properties.language_ietf ?? properties.language}`,
  ]
    .concat(
      properties.track_name
        ? ["--track-name", `0:${properties.track_name}`]
        : [],
    )
    .concat(
      flagOptions.flatMap(([option, isSet]) => [
        option,
        `0:${getBooleanFlag(isSet)}`,
      ]),
    )
}

// Builds the mkvmerge command that keeps every source track except the
// FLAC ones, adds each PCM file in its FLAC track's place, and keeps the
// source's track order.
export const buildReplaceFlacMkvMergeArgs = ({
  filePath,
  pcmTracks,
  tracks,
}: {
  filePath: string
  pcmTracks: Array<{ pcmFilePath: string; trackId: number }>
  tracks: Track[]
}): string[] => {
  const pcmFileIndexByTrackId = new Map(
    pcmTracks.map(({ trackId }, index) => [
      trackId,
      index + 1,
    ]),
  )

  const sourceArgs = (
    pcmTracks.length > 0
      ? [
          "--audio-tracks",
          "!".concat(
            pcmTracks
              .map(({ trackId }) => String(trackId))
              .join(","),
          ),
        ]
      : []
  ).concat(filePath)

  const pcmArgs = pcmTracks.flatMap(
    ({ pcmFilePath, trackId }) => {
      const track = tracks.find(({ id }) => id === trackId)

      if (track === undefined) {
        throw new Error(
          `Track ${trackId} is not in the source file.`,
        )
      }

      return buildReplacementTrackOptions(track)
        .concat([
          "--no-chapters",
          "--no-global-tags",
          "--no-track-tags",
          "--no-attachments",
        ])
        .concat(pcmFilePath)
    },
  )

  const trackOrder = tracks
    .map(({ id }) => {
      const pcmFileIndex = pcmFileIndexByTrackId.get(id)
      return pcmFileIndex === undefined
        ? `0:${id}`
        : `${pcmFileIndex}:0`
    })
    .join(",")

  return sourceArgs
    .concat(pcmArgs)
    .concat(trackOrder ? ["--track-order", trackOrder] : [])
}

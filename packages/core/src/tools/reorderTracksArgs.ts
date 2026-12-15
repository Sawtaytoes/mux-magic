import type {
  MkvTookNixTrackType,
  Track,
} from "./getMkvInfo.js"

// reorderTracks takes indexes within each track type: audio index 1 is
// the second audio track. A type with indexes keeps only those tracks,
// in that order. A type without indexes keeps all of its tracks in file
// order. The output always lists video first, then audio, then
// subtitles, the order every other file in the library has.
export type ReorderTrackIndexes = {
  audioTrackIndexes: number[]
  subtitlesTrackIndexes: number[]
  videoTrackIndexes: number[]
}

type TrackTypeRule = {
  ffmpegStreamType: string
  indexesKey: keyof ReorderTrackIndexes
  mkvMergeSelectionFlag: string
  trackType: MkvTookNixTrackType
}

const trackTypeRules: TrackTypeRule[] = [
  {
    ffmpegStreamType: "v",
    indexesKey: "videoTrackIndexes",
    mkvMergeSelectionFlag: "--video-tracks",
    trackType: "video",
  },
  {
    ffmpegStreamType: "a",
    indexesKey: "audioTrackIndexes",
    mkvMergeSelectionFlag: "--audio-tracks",
    trackType: "audio",
  },
  {
    ffmpegStreamType: "s",
    indexesKey: "subtitlesTrackIndexes",
    mkvMergeSelectionFlag: "--subtitle-tracks",
    trackType: "subtitles",
  },
]

const assertUniqueIndexes = ({
  indexes,
  trackType,
}: {
  indexes: number[]
  trackType: MkvTookNixTrackType
}) => {
  const duplicateIndex = indexes.find(
    (index, position) =>
      indexes.indexOf(index) !== position,
  )

  if (duplicateIndex !== undefined) {
    throw new Error(
      `${trackType} track index ${duplicateIndex} is listed more than once. Each track can appear only once in the reordered file.`,
    )
  }
}

const selectTracksOfType = ({
  indexes,
  trackType,
  tracks,
}: {
  indexes: number[]
  trackType: MkvTookNixTrackType
  tracks: Track[]
}) => {
  const tracksOfType = tracks.filter(
    ({ type }) => type === trackType,
  )

  if (indexes.length === 0) {
    return tracksOfType
  }

  assertUniqueIndexes({ indexes, trackType })

  return indexes.map((index) => {
    const track = tracksOfType.at(index)

    if (index < 0 || track === undefined) {
      throw new Error(
        `${trackType} track index ${index} does not exist; the file has ${tracksOfType.length} ${trackType} tracks.`,
      )
    }

    return track
  })
}

// The tracks the reordered file keeps, in output order.
export const selectReorderedTracks = ({
  tracks,
  ...trackIndexes
}: ReorderTrackIndexes & { tracks: Track[] }): Track[] =>
  trackTypeRules.flatMap(({ indexesKey, trackType }) =>
    selectTracksOfType({
      indexes: trackIndexes[indexesKey] ?? [],
      trackType,
      tracks,
    }),
  )

// mkvmerge copies every track header element, including Dolby Vision
// and other block addition mappings, which ffmpeg drops. Track
// selection options must come before the input file they apply to.
export const buildReorderTracksMkvMergeArgs = ({
  filePath,
  tracks,
  ...trackIndexes
}: ReorderTrackIndexes & {
  filePath: string
  tracks: Track[]
}): string[] => {
  const selectionArgs = trackTypeRules.flatMap(
    ({ indexesKey, mkvMergeSelectionFlag, trackType }) =>
      (trackIndexes[indexesKey] ?? []).length > 0
        ? [
            mkvMergeSelectionFlag,
            selectTracksOfType({
              indexes: trackIndexes[indexesKey],
              trackType,
              tracks,
            })
              .map(({ id }) => String(id))
              .join(","),
          ]
        : [],
  )

  const reorderedTracks = selectReorderedTracks({
    ...trackIndexes,
    tracks,
  })

  return selectionArgs
    .concat(filePath)
    .concat(
      reorderedTracks.length > 0
        ? [
            "--track-order",
            reorderedTracks
              .map(({ id }) => "0:".concat(String(id)))
              .join(","),
          ]
        : [],
    )
}

// For containers mkvmerge cannot write back, such as MP4 and MPEG-TS.
// Each type is mapped explicitly so video stays first; mapping `0` and
// then re-adding the listed types put video last. Data and attachment
// streams follow, as `-map 0` kept them.
export const buildReorderTracksFfmpegArgs = (
  trackIndexes: ReorderTrackIndexes,
): string[] =>
  ["-c", "copy"]
    .concat(
      trackTypeRules.flatMap(
        ({ ffmpegStreamType, indexesKey, trackType }) => {
          const indexes = trackIndexes[indexesKey] ?? []

          assertUniqueIndexes({ indexes, trackType })

          return indexes.length > 0
            ? indexes.flatMap((index) => [
                "-map",
                `0:${ffmpegStreamType}:${index}`,
              ])
            : ["-map", `0:${ffmpegStreamType}?`]
        },
      ),
    )
    .concat(["-map", "0:d?", "-map", "0:t?"])

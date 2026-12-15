import {
  getFilesAtDepth,
  logAndRethrowPipelineError,
  logInfo,
  logWarning,
} from "@mux-magic/tools"
import { concatMap, EMPTY, map, toArray } from "rxjs"
import { reorderTracksFfmpeg } from "../cli-spawn-operations/reorderTracksFfmpeg.js"
import { reorderTracksMkvMerge } from "../cli-spawn-operations/reorderTracksMkvMerge.js"
import { setOnlyFirstTracksAsDefault } from "../cli-spawn-operations/setOnlyFirstTracksAsDefault.js"
import { assertBlockAdditionMappingsKept } from "../tools/blockAdditionGuards.js"
import { filterIsVideoFile } from "../tools/filterIsVideoFile.js"
import { getIsMatroskaFile } from "../tools/getIsMatroskaFile.js"
import { getMkvInfo } from "../tools/getMkvInfo.js"
import { REORDERED_TRACKS_FOLDER_NAME } from "../tools/outputFolderNames.js"
import { withFileProgress } from "../tools/progressEmitter.js"
import { selectReorderedTracks } from "../tools/reorderTracksArgs.js"

type ReorderTracksRequiredProps = {
  audioTrackIndexes: number[]
  isRecursive: boolean
  sourcePath: string
  subtitlesTrackIndexes: number[]
  videoTrackIndexes: number[]
}

type ReorderTracksOptionalProps = {
  outputFolderName?: string
  isSkipOnTrackMisalignment?: boolean
}

export type ReorderTracksProps =
  ReorderTracksRequiredProps & ReorderTracksOptionalProps

export const reorderTracksDefaultProps = {
  outputFolderName: REORDERED_TRACKS_FOLDER_NAME,
  isSkipOnTrackMisalignment: false,
} satisfies ReorderTracksOptionalProps

export const reorderTracks = ({
  audioTrackIndexes,
  isRecursive,
  outputFolderName = reorderTracksDefaultProps.outputFolderName,
  isSkipOnTrackMisalignment = reorderTracksDefaultProps.isSkipOnTrackMisalignment,
  sourcePath,
  subtitlesTrackIndexes,
  videoTrackIndexes,
}: ReorderTracksProps) => {
  // No-op fast path so the YAML pipeline can include reorderTracks
  // unconditionally — the conditional 'should we reorder?' decision lives
  // in the caller's input arrays, not in branching that has to live in
  // the sequence YAML.
  const hasNoTrackIndexes =
    (!audioTrackIndexes ||
      audioTrackIndexes.length === 0) &&
    (!subtitlesTrackIndexes ||
      subtitlesTrackIndexes.length === 0) &&
    (!videoTrackIndexes || videoTrackIndexes.length === 0)
  if (hasNoTrackIndexes) {
    logInfo(
      "REORDER TRACKS",
      "No track indexes provided — skipping (no-op).",
    )
    return EMPTY
  }

  return getFilesAtDepth({
    depth: isRecursive ? 1 : 0,
    sourcePath,
  }).pipe(
    filterIsVideoFile(),
    // Per-file: reorder the tracks, then re-anchor the default tracks
    // on the reordered output. Emit a { sourceFilePath, outputFilePath }
    // record once both inner steps complete so job.results lists every
    // file that was actually reordered (instead of an array of nulls
    // from the discarded toArray of the inner setOnlyFirst pipe).
    withFileProgress((fileInfo) =>
      getMkvInfo(fileInfo.fullPath).pipe(
        concatMap(({ tracks }) => {
          const audioTrackCount = tracks.filter(
            ({ type }) => type === "audio",
          ).length
          const videoTrackCount = tracks.filter(
            ({ type }) => type === "video",
          ).length
          const subtitlesTrackCount = tracks.filter(
            ({ type }) => type === "subtitles",
          ).length

          const maxAudioIndex =
            audioTrackIndexes.length > 0
              ? Math.max(...audioTrackIndexes)
              : -1
          const maxVideoIndex =
            videoTrackIndexes.length > 0
              ? Math.max(...videoTrackIndexes)
              : -1
          const maxSubtitlesIndex =
            subtitlesTrackIndexes.length > 0
              ? Math.max(...subtitlesTrackIndexes)
              : -1

          const audioMisalignment =
            maxAudioIndex >= audioTrackCount
              ? {
                  expected: maxAudioIndex + 1,
                  got: audioTrackCount,
                }
              : null
          const videoMisalignment =
            maxVideoIndex >= videoTrackCount
              ? {
                  expected: maxVideoIndex + 1,
                  got: videoTrackCount,
                }
              : null
          const subtitlesMisalignment =
            maxSubtitlesIndex >= subtitlesTrackCount
              ? {
                  expected: maxSubtitlesIndex + 1,
                  got: subtitlesTrackCount,
                }
              : null

          const firstMisalignment =
            audioMisalignment ??
            videoMisalignment ??
            subtitlesMisalignment

          if (firstMisalignment) {
            const { expected, got } = firstMisalignment

            if (isSkipOnTrackMisalignment) {
              logWarning(
                "REORDER TRACKS",
                `skipped — track misalignment, expected ${expected}, got ${got}`,
              )
              return EMPTY
            }

            throw new Error(
              `Track misalignment: expected ${expected} tracks, got ${got}. tracks should align if the command was added correctly.`,
            )
          }

          // Matroska goes through mkvmerge, which keeps Dolby Vision
          // and other block additions that an ffmpeg remux drops, and
          // the output is then checked for every one the source had.
          // Other containers, which mkvmerge cannot write, stay on
          // ffmpeg.
          const reorderedFilePathObservable =
            getIsMatroskaFile(fileInfo.fullPath)
              ? reorderTracksMkvMerge({
                  audioTrackIndexes,
                  filePath: fileInfo.fullPath,
                  outputFolderName,
                  subtitlesTrackIndexes,
                  tracks,
                  videoTrackIndexes,
                }).pipe(
                  concatMap((outputFilePath) =>
                    assertBlockAdditionMappingsKept({
                      commandName: "reorderTracks",
                      keptTrackIds: selectReorderedTracks({
                        audioTrackIndexes,
                        subtitlesTrackIndexes,
                        tracks,
                        videoTrackIndexes,
                      }).map(({ id }) => id),
                      outputFilePath,
                      sourceFilePath: fileInfo.fullPath,
                    }),
                  ),
                )
              : reorderTracksFfmpeg({
                  audioTrackIndexes,
                  filePath: fileInfo.fullPath,
                  outputFolderName,
                  subtitlesTrackIndexes,
                  videoTrackIndexes,
                })

          return reorderedFilePathObservable.pipe(
            concatMap((outputFilePath) =>
              setOnlyFirstTracksAsDefault({
                filePath: outputFilePath,
              }).pipe(
                toArray(),
                map(() => ({
                  outputFilePath,
                  sourceFilePath: fileInfo.fullPath,
                })),
              ),
            ),
          )
        }),
      ),
    ),
    logAndRethrowPipelineError(reorderTracks),
  )
}

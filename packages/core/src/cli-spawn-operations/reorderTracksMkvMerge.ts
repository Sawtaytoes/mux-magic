import { dirname } from "node:path"
import { addFolderNameBeforeFilename } from "@mux-magic/tools"
import { concatMap, map, of, throwIfEmpty } from "rxjs"
import type { Track } from "../tools/getMkvInfo.js"
import { makeDirectory } from "../tools/guardedFileWrites.js"
import { REORDERED_TRACKS_FOLDER_NAME } from "../tools/outputFolderNames.js"
import {
  buildReorderTracksMkvMergeArgs,
  type ReorderTrackIndexes,
} from "../tools/reorderTracksArgs.js"
import { runMkvMerge } from "./runMkvMerge.js"

export const reorderTracksFolderName =
  REORDERED_TRACKS_FOLDER_NAME

type ReorderTracksMkvMergeRequiredProps =
  ReorderTrackIndexes & {
    filePath: string
    // The file's tracks from `mkvmerge --identify`, which map each
    // per-type index to the track ID mkvmerge needs.
    tracks: Track[]
  }

type ReorderTracksMkvMergeOptionalProps = {
  outputFolderName?: string
}

export type ReorderTracksMkvMergeProps =
  ReorderTracksMkvMergeRequiredProps &
    ReorderTracksMkvMergeOptionalProps

export const reorderTracksMkvMergeDefaultProps = {
  outputFolderName: REORDERED_TRACKS_FOLDER_NAME,
} satisfies ReorderTracksMkvMergeOptionalProps

// Reorders a Matroska file's tracks with mkvmerge, which keeps Dolby
// Vision (`dvcC`, `hvcE`) and other block additions that an ffmpeg
// remux drops. Emits the output file path.
export const reorderTracksMkvMerge = ({
  audioTrackIndexes,
  filePath,
  outputFolderName = reorderTracksMkvMergeDefaultProps.outputFolderName,
  subtitlesTrackIndexes,
  tracks,
  videoTrackIndexes,
}: ReorderTracksMkvMergeProps) =>
  of(
    addFolderNameBeforeFilename({
      filePath,
      folderName: outputFolderName,
    }),
  ).pipe(
    concatMap((outputFilePath) =>
      makeDirectory(dirname(outputFilePath)).pipe(
        map(() => outputFilePath),
      ),
    ),
    concatMap((outputFilePath) =>
      runMkvMerge({
        args: buildReorderTracksMkvMergeArgs({
          audioTrackIndexes,
          filePath,
          subtitlesTrackIndexes,
          tracks,
          videoTrackIndexes,
        }),
        outputFilePath,
      }).pipe(
        // runMkvMerge logs a failure and completes without a value. The
        // command must not then skip its checks and report success.
        throwIfEmpty(
          () =>
            new Error(
              `mkvmerge could not reorder the tracks of "${filePath}"; see the mkvmerge log above.`,
            ),
        ),
        map(() => outputFilePath),
      ),
    ),
  )

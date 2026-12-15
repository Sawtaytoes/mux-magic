import { dirname } from "node:path"
import { addFolderNameBeforeFilename } from "@mux-magic/tools"
import { concatMap, map, of } from "rxjs"
import { makeDirectory } from "../tools/guardedFileWrites.js"
import { REORDERED_TRACKS_FOLDER_NAME } from "../tools/outputFolderNames.js"
import { buildReorderTracksFfmpegArgs } from "../tools/reorderTracksArgs.js"
import { runFfmpeg } from "./runFfmpeg.js"

export const reorderedTracksPath =
  REORDERED_TRACKS_FOLDER_NAME

export type AudioTrackInfo = {
  audioTrackIndex: number
  bitDepth: string
}

type ReorderTracksFfmpegRequiredProps = {
  audioTrackIndexes: number[]
  filePath: string
  subtitlesTrackIndexes: number[]
  videoTrackIndexes: number[]
}

type ReorderTracksFfmpegOptionalProps = {
  outputFolderName?: string
}

export type ReorderTracksFfmpegProps =
  ReorderTracksFfmpegRequiredProps &
    ReorderTracksFfmpegOptionalProps

export const reorderTracksFfmpegDefaultProps = {
  outputFolderName: REORDERED_TRACKS_FOLDER_NAME,
} satisfies ReorderTracksFfmpegOptionalProps

// For containers other than Matroska only: an ffmpeg remux drops
// Matroska block additions such as Dolby Vision `hvcE`, so reorderTracks
// sends Matroska files to reorderTracksMkvMerge instead.
export const reorderTracksFfmpeg = ({
  audioTrackIndexes,
  filePath,
  outputFolderName = reorderTracksFfmpegDefaultProps.outputFolderName,
  subtitlesTrackIndexes,
  videoTrackIndexes,
}: ReorderTracksFfmpegProps) =>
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
      runFfmpeg({
        args: buildReorderTracksFfmpegArgs({
          audioTrackIndexes,
          subtitlesTrackIndexes,
          videoTrackIndexes,
        }),
        inputFilePaths: [filePath],
        outputFilePath,
      }).pipe(map(() => outputFilePath)),
    ),
  )

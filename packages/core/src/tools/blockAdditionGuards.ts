import { map, type Observable, zip } from "rxjs"
import { getBlockAdditionMappings } from "../cli-spawn-operations/getBlockAdditionMappings.js"
import {
  type BlockAdditionMapping,
  findLostBlockAdditionMappings,
} from "./parseMatroskaBlockAdditionMappings.js"

const describeMappings = (
  mappings: BlockAdditionMapping[],
) =>
  Array.from(
    new Set(mappings.map(({ name }) => name)),
  ).join(", ")

// For a command that rewrites a file's video through ffmpeg. ffmpeg
// drops Matroska block additions it does not know, such as the Dolby
// Vision enhancement-layer configuration `hvcE`, so such a command
// refuses a file that has any, instead of writing a damaged copy.
// Emits the file path when the file has none.
export const assertNoBlockAdditionMappings = ({
  commandName,
  filePath,
}: {
  commandName: string
  filePath: string
}): Observable<string> =>
  getBlockAdditionMappings(filePath).pipe(
    map((mappings) => {
      if (mappings.length > 0) {
        throw new Error(
          `${commandName} refuses "${filePath}": it has Matroska block additions (${describeMappings(mappings)}), such as Dolby Vision, and ${commandName} rewrites the video through ffmpeg, which drops the ones it does not know, such as the Dolby Vision enhancement-layer configuration hvcE. Remux this file with mkvmerge instead.`,
        )
      }

      return filePath
    }),
  )

// Proves a remux kept every block addition its kept source tracks
// carried. Emits the output path when it did.
export const assertBlockAdditionMappingsKept = ({
  commandName,
  keptTrackIds,
  outputFilePath,
  sourceFilePath,
}: {
  commandName: string
  keptTrackIds: number[]
  outputFilePath: string
  sourceFilePath: string
}): Observable<string> =>
  zip(
    getBlockAdditionMappings(sourceFilePath),
    getBlockAdditionMappings(outputFilePath),
  ).pipe(
    map(([sourceMappings, outputMappings]) => {
      const lostMappingNames =
        findLostBlockAdditionMappings({
          keptTrackIds,
          outputMappings,
          sourceMappings,
        })

      if (lostMappingNames.length > 0) {
        throw new Error(
          `${commandName} output "${outputFilePath}" lost Matroska block additions (${lostMappingNames.join(", ")}) that "${sourceFilePath}" has, such as Dolby Vision. Do not use that output.`,
        )
      }

      return outputFilePath
    }),
  )

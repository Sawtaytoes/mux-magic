import { dirname } from "node:path"
import {
  addFolderNameBeforeFilename,
  logWarning,
} from "@mux-magic/tools"
import {
  concatMap,
  finalize,
  from,
  map,
  throwIfEmpty,
  toArray,
} from "rxjs"
import type { Track } from "../tools/getMkvInfo.js"
import { getOutputPath } from "../tools/getOutputPath.js"
import {
  makeDirectory,
  unlink,
} from "../tools/guardedFileWrites.js"
import {
  buildFlacTrackToPcmFfmpegArgs,
  buildReplaceFlacMkvMergeArgs,
  type FlacTrack,
} from "../tools/replaceFlacWithPcmAudioArgs.js"
import { runFfmpeg } from "./runFfmpeg.js"
import { runMkvMerge } from "./runMkvMerge.js"

// The PCM files sit in the output folder, on the same disk as the
// output, until mkvmerge has muxed them; a feature's PCM track can be
// several gigabytes.
export const getPcmTrackFilePath = ({
  filePath,
  outputFolderName,
  trackId,
}: {
  filePath: string
  outputFolderName: string
  trackId: number
}) =>
  getOutputPath({
    fileExtension: `.pcm-track-${trackId}.mka`,
    filePath,
    folderName: outputFolderName,
  })

// Replaces each FLAC track of a Matroska file with PCM at the same bit
// depth. ffmpeg converts only the audio; mkvmerge muxes the result, so
// Dolby Vision (`dvcC`, `hvcE`) and every other track header survive.
// Emits the output file path.
export const replaceFlacWithPcmAudioMkvMerge = ({
  filePath,
  flacTracks,
  outputFolderName,
  tracks,
}: {
  filePath: string
  flacTracks: FlacTrack[]
  outputFolderName: string
  tracks: Track[]
}) => {
  const pcmTracks = flacTracks.map(({ trackId }) => ({
    pcmFilePath: getPcmTrackFilePath({
      filePath,
      outputFolderName,
      trackId,
    }),
    trackId,
  }))

  const outputFilePath = addFolderNameBeforeFilename({
    filePath,
    folderName: outputFolderName,
  })

  return makeDirectory(dirname(outputFilePath)).pipe(
    concatMap(() => from(flacTracks)),
    concatMap((flacTrack, index) =>
      runFfmpeg({
        args: buildFlacTrackToPcmFfmpegArgs(flacTrack),
        inputFilePaths: [filePath],
        outputFilePath: pcmTracks[index].pcmFilePath,
      }).pipe(
        // runFfmpeg completes without a value when ffmpeg fails. Muxing
        // then would drop that FLAC track with nothing in its place.
        throwIfEmpty(
          () =>
            new Error(
              `ffmpeg could not convert FLAC audio track ${flacTrack.audioTrackIndex} of "${filePath}" to PCM.`,
            ),
        ),
      ),
    ),
    toArray(),
    concatMap(() =>
      runMkvMerge({
        args: buildReplaceFlacMkvMergeArgs({
          filePath,
          pcmTracks,
          tracks,
        }),
        outputFilePath,
      }),
    ),
    map(() => outputFilePath),
    finalize(() => {
      pcmTracks.forEach(({ pcmFilePath }) => {
        Promise.resolve()
          .then(() => unlink(pcmFilePath))
          .catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") {
              logWarning(
                "REPLACE FLAC WITH PCM",
                `Could not remove ${pcmFilePath}: ${error.message}`,
              )
            }
          })
      })
    }),
  )
}

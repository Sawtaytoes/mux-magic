import { basename, dirname, extname, join } from "node:path"
import {
  addFolderNameBeforeFilename,
  logWarning,
} from "@mux-magic/tools"
import {
  catchError,
  concatMap,
  defer,
  finalize,
  from,
  map,
  shareReplay,
  throwError,
  throwIfEmpty,
  toArray,
} from "rxjs"
import type { Track } from "../tools/getMkvInfo.js"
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
  join(
    dirname(filePath),
    outputFolderName,
    `${basename(filePath, extname(filePath))}.pcm-track-${trackId}.mka`,
  )

const removePcmTrackFiles = (pcmFilePaths: string[]) =>
  Promise.all(
    pcmFilePaths.map((pcmFilePath) =>
      Promise.resolve()
        .then(() => unlink(pcmFilePath))
        .catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") {
            logWarning(
              "REPLACE FLAC WITH PCM",
              `Could not remove ${pcmFilePath}: ${error.message}`,
            )
          }
        }),
    ),
  )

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
  const pcmFilePaths = pcmTracks.map(
    ({ pcmFilePath }) => pcmFilePath,
  )

  const outputFilePath = addFolderNameBeforeFilename({
    filePath,
    folderName: outputFolderName,
  })

  return makeDirectory(dirname(outputFilePath)).pipe(
    concatMap(() => {
      // Removes the PCM files once per run, whichever of success,
      // failure, and cancellation reaches it first; later callers wait
      // on, or replay, that one removal.
      const removePcmTrackFilesOnce = defer(() =>
        removePcmTrackFiles(pcmFilePaths),
      ).pipe(shareReplay(1))

      return from(flacTracks).pipe(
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
          }).pipe(
            // runMkvMerge logs a failure and completes without a value. The
            // command must not then report the file as converted.
            throwIfEmpty(
              () =>
                new Error(
                  `mkvmerge could not mux the PCM audio into "${outputFilePath}"; see the mkvmerge log above.`,
                ),
            ),
          ),
        ),
        // The PCM files are removed before the output path is emitted,
        // so they are gone when the caller sees the result.
        concatMap(() =>
          removePcmTrackFilesOnce.pipe(
            map(() => outputFilePath),
          ),
        ),
        catchError((error: unknown) =>
          removePcmTrackFilesOnce.pipe(
            concatMap(() => throwError(() => error)),
          ),
        ),
        // A canceled job unsubscribes before either path above runs.
        // Remove the files then too, without waiting.
        finalize(() => {
          removePcmTrackFilesOnce.subscribe({
            error: () => {},
          })
        }),
      )
    }),
  )
}

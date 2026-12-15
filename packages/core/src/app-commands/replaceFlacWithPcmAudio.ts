import {
  getFilesAtDepth,
  logAndRethrowPipelineError,
  logInfo,
} from "@mux-magic/tools"
import {
  concatMap,
  filter,
  map,
  tap,
  toArray,
  zip,
} from "rxjs"
import {
  convertFlacToPcmAudio,
  convertFlacToPcmAudioDefaultProps,
} from "../cli-spawn-operations/convertFlacToPcmAudio.js"
import { replaceFlacWithPcmAudioMkvMerge } from "../cli-spawn-operations/replaceFlacWithPcmAudioMkvMerge.js"
import { assertBlockAdditionMappingsKept } from "../tools/blockAdditionGuards.js"
import { filterIsVideoFile } from "../tools/filterIsVideoFile.js"
import { getIsMatroskaFile } from "../tools/getIsMatroskaFile.js"
import {
  type AudioTrack,
  getMediaInfo,
} from "../tools/getMediaInfo.js"
import { getMkvInfo } from "../tools/getMkvInfo.js"
import { withFileProgress } from "../tools/progressEmitter.js"
import { selectFlacTracks } from "../tools/replaceFlacWithPcmAudioArgs.js"

type ReplaceFlacWithPcmAudioRequiredProps = {
  isRecursive: boolean
  sourcePath: string
}

type ReplaceFlacWithPcmAudioOptionalProps = {
  outputFolderName?: string
}

export type ReplaceFlacWithPcmAudioProps =
  ReplaceFlacWithPcmAudioRequiredProps &
    ReplaceFlacWithPcmAudioOptionalProps

export const replaceFlacWithPcmAudioDefaultProps = {
  outputFolderName:
    convertFlacToPcmAudioDefaultProps.outputFolderName,
} satisfies ReplaceFlacWithPcmAudioOptionalProps

const getMediaInfoAudioTracks = (filePath: string) =>
  getMediaInfo(filePath).pipe(
    filter(Boolean),
    map(({ media }) => media),
    filter(Boolean),
    map(({ track }) =>
      track.filter(
        (mediaInfoTrack): mediaInfoTrack is AudioTrack =>
          mediaInfoTrack["@type"] === "Audio",
      ),
    ),
  )

// Matroska: ffmpeg converts only the FLAC tracks; mkvmerge muxes the
// file, so Dolby Vision `hvcE` and every other track header survive.
// The output is then checked for every block addition the source had.
const replaceFlacInMatroskaFile = ({
  filePath,
  outputFolderName,
}: {
  filePath: string
  outputFolderName: string
}) =>
  zip(
    getMkvInfo(filePath),
    getMediaInfoAudioTracks(filePath),
  ).pipe(
    concatMap(([{ tracks }, mediaInfoAudioTracks]) =>
      replaceFlacWithPcmAudioMkvMerge({
        filePath,
        flacTracks: selectFlacTracks({
          mediaInfoAudioTracks,
          tracks,
        }),
        outputFolderName,
        tracks,
      }).pipe(
        concatMap((outputFilePath) =>
          assertBlockAdditionMappingsKept({
            commandName: "replaceFlacWithPcmAudio",
            keptTrackIds: tracks.map(({ id }) => id),
            outputFilePath,
            sourceFilePath: filePath,
          }),
        ),
      ),
    ),
  )

// Other containers, which mkvmerge cannot write back, keep the ffmpeg
// remux. Block additions are Matroska-only.
const replaceFlacInOtherFile = ({
  filePath,
  outputFolderName,
}: {
  filePath: string
  outputFolderName: string
}) =>
  getMediaInfoAudioTracks(filePath).pipe(
    concatMap((audioTracks) =>
      convertFlacToPcmAudio({
        audioTrackInfos: audioTracks.flatMap(
          (track, audioTrackIndex) =>
            track.Format === "FLAC" && track.BitDepth
              ? [
                  {
                    audioTrackIndex,
                    bitDepth: track.BitDepth,
                  },
                ]
              : [],
        ),
        filePath,
        outputFolderName,
      }),
    ),
  )

export const replaceFlacWithPcmAudio = ({
  isRecursive,
  outputFolderName = replaceFlacWithPcmAudioDefaultProps.outputFolderName,
  sourcePath,
}: ReplaceFlacWithPcmAudioProps) =>
  getFilesAtDepth({
    depth: isRecursive ? 1 : 0,
    sourcePath,
  }).pipe(
    filterIsVideoFile(),
    withFileProgress((fileInfo) =>
      (getIsMatroskaFile(fileInfo.fullPath)
        ? replaceFlacInMatroskaFile({
            filePath: fileInfo.fullPath,
            outputFolderName,
          })
        : replaceFlacInOtherFile({
            filePath: fileInfo.fullPath,
            outputFolderName,
          })
      ).pipe(
        tap(() => {
          logInfo(
            "CREATED PCM AUDIO CONVERSION FILE",
            fileInfo.fullPath,
          )
        }),
        filter(Boolean),
      ),
    ),
    toArray(),
    logAndRethrowPipelineError(replaceFlacWithPcmAudio),
  )

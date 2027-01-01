import { stat } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { logWarning } from "@mux-magic/tools"
import type { VideoGeometry } from "./addAnamorphicLayoutResolution.js"
import {
  readMatroskaTracks,
  readMatroskaVideoGeometry,
} from "./matroskaSubtitleHeaders.js"
import { EXTRACTED_SUBTITLES_FOLDER_NAME } from "./outputFolderNames.js"

// `extractSubtitles` writes `<folder>/EXTRACTED-SUBTITLES/<video name>/*.ass`
// for `<folder>/<video name>.mkv`. Only that folder name proves which video the
// subtitles came from, so any other layout has no source video.
const getSourceVideoPath = (subtitleFilePath: string) => {
  const videoNameFolderPath = dirname(subtitleFilePath)
  const extractionFolderPath = dirname(videoNameFolderPath)
  return basename(extractionFolderPath) ===
    EXTRACTED_SUBTITLES_FOLDER_NAME
    ? join(
        dirname(extractionFolderPath),
        `${basename(videoNameFolderPath)}.mkv`,
      )
    : undefined
}

// An .ass file says nothing about its video. Extracted subtitles still have
// their source MKV in a known place, so read the shape from there. A file with
// no such MKV gets `undefined`, and an MKV this reader cannot parse gets a
// warning: the other default rules do not need the video, so neither may fail
// the step.
export const readExtractedSubtitleVideoGeometry = (
  subtitleFilePath: string,
): Promise<VideoGeometry | undefined> => {
  const videoPath = getSourceVideoPath(subtitleFilePath)

  if (videoPath === undefined) {
    return Promise.resolve(undefined)
  }

  return stat(videoPath).then(
    () =>
      readMatroskaTracks(videoPath)
        .then(({ buffer }) =>
          readMatroskaVideoGeometry(buffer),
        )
        .catch((error: unknown) => {
          logWarning(
            "SUBTITLE WIDTH NOT CHECKED",
            `${videoPath}: ${String(error)}`,
          )
          return undefined
        }),
    () => undefined,
  )
}

import { stat } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { logWarning } from "@mux-magic/tools"
import type { VideoGeometry } from "./addAnamorphicLayoutResolution.js"
import {
  readMatroskaTracks,
  readMatroskaVideoGeometry,
} from "./matroskaSubtitleHeaders.js"

// `extractSubtitles` writes `<folder>/EXTRACTED-SUBTITLES/<video name>/*.ass`
// for `<folder>/<video name>.mkv`. `addSubtitles` pairs on the same folder name.
const getSourceVideoPath = (subtitleFilePath: string) => {
  const videoNameFolderPath = dirname(subtitleFilePath)
  return join(
    dirname(dirname(videoNameFolderPath)),
    `${basename(videoNameFolderPath)}.mkv`,
  )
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

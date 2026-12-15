import { dirname, join } from "node:path"
import type { LanguageSelection } from "@mux-magic/api/src/api/languageSelection.js"
import { concatMap, endWith } from "rxjs"
import { getExtractedSubtitleLanguage } from "../tools/extractedSubtitleLanguage.js"
import { getIsForcedSubtitleFile } from "../tools/forcedSubtitleFiles.js"
import { SUBTITLED_FOLDER_NAME } from "../tools/outputFolderNames.js"
import {
  decodeSubtitleTrackName,
  findEncodedTrackName,
} from "../tools/subtitleTrackNames.js"
import { defineLanguageForUndefinedTracks } from "./defineLanguageForUndefinedTracks.js"
import { runMkvMerge } from "./runMkvMerge.js"

export const subtitledFolderName = SUBTITLED_FOLDER_NAME

const trackNameArgsOf = (
  encodedSegment: string | undefined,
) =>
  encodedSegment
    ? [
        "--track-name",
        `0:${decodeSubtitleTrackName(encodedSegment)}`,
      ]
    : []

// mkvmerge reads a standalone subtitle file as `und`, and the language fix
// after the merge then labels every such track with one fallback language.
// An extracted file names its source track's language, so that language is
// set on the track before the fallback can run.
const languageArgsOf = (subtitleFilePath: string) => {
  const languageCode = getExtractedSubtitleLanguage(
    subtitleFilePath,
  )

  return languageCode
    ? ["--language", `0:${languageCode}`]
    : []
}

// The merge rebuilds every subtitle track, and mkvmerge sets no forced
// flag on its own, so a forced signs track came back unforced. The flag
// is restored from the filename, and only ever set: an unforced file adds
// nothing, which leaves mkvmerge's own default (not forced) in place.
const forcedArgsOf = (subtitleFilePath: string) =>
  getIsForcedSubtitleFile(subtitleFilePath)
    ? ["--forced-display-flag", "0:1"]
    : []

// mkvmerge applies `--sync` to the NEXT input file only, so the offset
// is repeated before every subtitle file. A single `--sync` ahead of the
// list shifted the first file and left the rest (a signs track beside
// its dialogue track) at their original times.
const syncArgsOfWholeMilliseconds = (
  wholeOffsetInMilliseconds: number,
) =>
  wholeOffsetInMilliseconds
    ? ["--sync", `-1:${wholeOffsetInMilliseconds}`]
    : []

// mkvmerge rejects a fractional value ("Invalid sync option"), and a
// chapter-derived offset is often fractional, so it is rounded first.
const syncArgsOf = (
  offsetInMilliseconds: number | undefined,
) =>
  syncArgsOfWholeMilliseconds(
    Math.round(offsetInMilliseconds ?? 0),
  )

// The track name is provenance — which group the subs came from. A
// standalone subtitle file can't carry it, so extraction encodes it into
// the filename and this puts it back on the muxed track.
export const buildSubtitleSourceArgs = ({
  offsetInMilliseconds,
  subtitlesFilesPaths,
}: {
  offsetInMilliseconds?: number
  subtitlesFilesPaths: ReadonlyArray<string>
}) =>
  subtitlesFilesPaths.flatMap((subtitleFilePath) =>
    syncArgsOf(offsetInMilliseconds)
      .concat(languageArgsOf(subtitleFilePath))
      .concat(
        trackNameArgsOf(
          findEncodedTrackName(subtitleFilePath),
        ),
      )
      .concat(forcedArgsOf(subtitleFilePath))
      .concat(subtitleFilePath),
  )

type MergeSubtitlesMkvMergeRequiredProps = {
  attachmentFilePaths: string[]
  destinationFilePath: string
  subtitlesFilesPaths: string[]
  subtitlesLanguage: LanguageSelection
}

type MergeSubtitlesMkvMergeOptionalProps = {
  chaptersFilePath?: string
  offsetInMilliseconds?: number
  outputFolderName?: string
}

export type MergeSubtitlesMkvMergeProps =
  MergeSubtitlesMkvMergeRequiredProps &
    MergeSubtitlesMkvMergeOptionalProps

export const mergeSubtitlesMkvMergeDefaultProps = {
  outputFolderName: SUBTITLED_FOLDER_NAME,
} satisfies MergeSubtitlesMkvMergeOptionalProps

export const mergeSubtitlesMkvMerge = ({
  attachmentFilePaths,
  destinationFilePath,
  chaptersFilePath,
  offsetInMilliseconds,
  outputFolderName = mergeSubtitlesMkvMergeDefaultProps.outputFolderName,
  subtitlesFilesPaths,
  subtitlesLanguage,
}: MergeSubtitlesMkvMergeProps) =>
  runMkvMerge({
    args: [
      "--no-subtitles",

      destinationFilePath,

      "--no-video",
      "--no-audio",
      "--no-chapters",
      "--no-buttons",
      "--no-global-tags",

      ...buildSubtitleSourceArgs({
        offsetInMilliseconds,
        subtitlesFilesPaths,
      }),

      ...(chaptersFilePath
        ? ["--chapters", chaptersFilePath]
        : []),

      ...(attachmentFilePaths || []).flatMap(
        (attachmentFilePath) => [
          "--attach-file",
          attachmentFilePath,
        ],
      ),
    ],
    outputFilePath: destinationFilePath.replace(
      dirname(destinationFilePath),
      join(dirname(destinationFilePath), outputFolderName),
    ),
  }).pipe(
    concatMap(() =>
      defineLanguageForUndefinedTracks({
        filePath: destinationFilePath.replace(
          dirname(destinationFilePath),
          join(
            dirname(destinationFilePath),
            outputFolderName,
          ),
        ),
        languageSelection: subtitlesLanguage,
        trackType: "subtitles",
      }).pipe(
        // TODO: Remove this. It's causing 2 logs instead of 1.
        // This would normally go to the next step in the pipeline, but there are sometimes no "und" language tracks, so we need to utilize this `endWith` to continue in the event the `filter` stopped us.
        endWith(null),
      ),
    ),
  )

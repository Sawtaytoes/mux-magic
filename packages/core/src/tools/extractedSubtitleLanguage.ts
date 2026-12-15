import { basename } from "node:path"

// extractSubtitles names each file `track<N>.<lang>[.name-…][.forced].<ext>`,
// and `<lang>` is the ISO 639-2 code mkvmerge reported for the source track.
// A standalone subtitle file carries no language, so mkvmerge reads it as
// `und`; this is where the merge gets the original language back.
const extractedSubtitleFilenamePattern =
  /^track\d+\.([a-z]{3})\./

const undefinedLanguageCode = "und"

// Only a file in extraction's own layout counts. A hand-named sidecar such
// as `The.Art.of.War.srt` must not turn a title word ("art", "war" are both
// ISO 639-2 codes) into a language, so those files keep the merge's
// fallback language. `und` is not a language to restore either.
export const getExtractedSubtitleLanguage = (
  subtitleFilePath: string,
) => {
  const languageCode = basename(subtitleFilePath).match(
    extractedSubtitleFilenamePattern,
  )?.[1]

  return languageCode === undefinedLanguageCode
    ? undefined
    : languageCode
}

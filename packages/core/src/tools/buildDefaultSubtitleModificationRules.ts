// Type-only cross-package import: the schema lives in @mux-magic/api (built
// with @hono/zod-openapi, which core deliberately does not pull in).
// `import type` erases at compile time so no Hono runtime leaks into core.
import type { assModificationRuleSchema } from "@mux-magic/api/src/api/schemas.js"
import type { z } from "zod"
import type { SubtitleFileMetadata } from "../app-commands/getSubtitleMetadata.js"
import { createIgnoredStyleNameMatcher } from "./createIgnoredStyleNameMatcher.js"

export type SubtitleModificationRule = z.infer<
  typeof assModificationRuleSchema
>

const IGNORED_STYLE_NAMES_REGEX_STRING =
  "signs?|opening|ending|credits?|on[ _-]*screen"
const IGNORED_STYLE_NAME_WORDS = [
  "op",
  "ed",
  "ncop",
  "nced",
  "ope",
  "opr",
  "opj",
  "opjp",
  "opja",
  "opkara",
  "optl",
  "opv",
  "opa",
  "opi",
  "open",
  "opro",
  "openg",
  "opengs",
  "oprom",
  "oproms",
  "oproa",
  "oprob",
  "ede",
  "edr",
  "edj",
  "edjp",
  "edja",
  "edkara",
  "edtl",
  "edv",
  "eda",
  "edi",
  "eden",
  "edro",
  "edroma",
  "edrom",
  "edeng",
  "edengs",
  "edroms",
  "edrob",
  "oped",
  "song",
  "songs",
  "singing",
  "music",
  "karaoke",
  "poem",
  "poems",
  "title",
  "titles",
  "continued",
  // Song style words found in the anime library on 2026-11-29: lyric lines,
  // karaoke, romaji, insert songs, choruses, duets, compact song labels, and
  // the opening/ending English/romaji labels OE, OR, EE and ER ("Neo OE").
  "lyric",
  "lyrics",
  "kara",
  "karakoee",
  "romaji",
  "romanji",
  "insert",
  "inserts",
  "ins",
  "chorus",
  "duet",
  "songe",
  "songj",
  "songeng",
  "songjp",
  "engsong",
  "oe",
  "or",
  "ee",
  "er",
]

export const isDefaultIgnoredStyleName =
  createIgnoredStyleNameMatcher({
    ignoredStyleNamesRegexString:
      IGNORED_STYLE_NAMES_REGEX_STRING,
    ignoredStyleNameWords: IGNORED_STYLE_NAME_WORDS,
  })

// Heuristic rule generator: given the parsed [Script Info] + [V4+ Styles]
// metadata for every .ass file in a series, return the modifications most
// fansub releases need to play correctly in modern players (correct YCbCr
// matrix, sane vertical/horizontal margins, ScriptType bump). Mirrors the
// flow that lived in `media-sync`'s anime-subtitle pipeline; lifted here so
// the API can call it directly from the new computeDefaultSubtitleRules
// command without media-sync needing to compute rules client-side.
export const buildDefaultSubtitleModificationRules = (
  subtitlesMetadata: SubtitleFileMetadata[],
): SubtitleModificationRule[] => {
  const scriptTypeRule: SubtitleModificationRule = {
    type: "setScriptInfo",
    key: "ScriptType",
    value: "v4.00+",
  }

  const hasIncorrectColorspace = subtitlesMetadata.some(
    ({ scriptInfo }) =>
      scriptInfo["YCbCr Matrix"] === "TV.601" &&
      !(
        scriptInfo.PlayResX === "640" &&
        scriptInfo.PlayResY === "480"
      ),
  )

  const colorspaceRules: SubtitleModificationRule[] =
    hasIncorrectColorspace
      ? [
          {
            type: "setScriptInfo",
            key: "YCbCr Matrix",
            value: "TV.709",
          },
        ]
      : []

  // Resolution scaling has a TODO in media-sync (didn't always work for
  // every show). Preserve that behavior by leaving the flag false here so
  // the rule generator stays a 1:1 port.
  const hasIncorrectResolution = false

  const firstScriptInfo =
    subtitlesMetadata[0]?.scriptInfo ?? {}
  const targetWidth = hasIncorrectResolution
    ? 1920
    : Number(firstScriptInfo.PlayResX ?? "1920") || 1920
  const targetHeight = hasIncorrectResolution
    ? 1080
    : Number(firstScriptInfo.PlayResY ?? "1080") || 1080
  const marginV = Math.round((targetHeight / 1080) * 90)
  const marginLRValue = Math.round(
    (200 / 1920) * targetWidth,
  )
  const marginLRThreshold = Math.round(
    (160 / 1920) * targetWidth,
  )

  const isNeedingMarginLR =
    hasIncorrectResolution ||
    subtitlesMetadata.some(({ styles }) =>
      styles.some(
        (style) =>
          !isDefaultIgnoredStyleName(style.Name ?? "") &&
          (Number(style.MarginL ?? "0") <
            marginLRThreshold ||
            Number(style.MarginR ?? "0") <
              marginLRThreshold),
      ),
    )

  const styleFields: Record<string, string> = {
    MarginV: String(marginV),
    ...(isNeedingMarginLR
      ? {
          MarginL: String(marginLRValue),
          MarginR: String(marginLRValue),
        }
      : {}),
  }

  const styleFieldsRule: SubtitleModificationRule = {
    type: "setStyleFields",
    fields: styleFields,
    ignoredStyleNamesRegexString:
      IGNORED_STYLE_NAMES_REGEX_STRING,
    ignoredStyleNameWords: IGNORED_STYLE_NAME_WORDS,
  }

  const seedRules: SubtitleModificationRule[] = [
    scriptTypeRule,
  ]
  return seedRules
    .concat(colorspaceRules)
    .concat(styleFieldsRule)
}

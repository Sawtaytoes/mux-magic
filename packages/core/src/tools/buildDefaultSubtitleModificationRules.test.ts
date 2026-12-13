import { describe, expect, test } from "vitest"
import type { SubtitleFileMetadata } from "../app-commands/getSubtitleMetadata.js"
import { buildDefaultSubtitleModificationRules } from "./buildDefaultSubtitleModificationRules.js"
import { createIgnoredStyleNameMatcher } from "./createIgnoredStyleNameMatcher.js"

const isDefaultIgnoredStyleName = (() => {
  const styleRule = buildDefaultSubtitleModificationRules(
    [],
  ).find((rule) => rule.type === "setStyleFields")
  if (styleRule?.type !== "setStyleFields") {
    throw new Error("The default rules lack setStyleFields")
  }
  return createIgnoredStyleNameMatcher({
    ignoredStyleNamesRegexString:
      styleRule.ignoredStyleNamesRegexString,
    ignoredStyleNameWords: styleRule.ignoredStyleNameWords,
  })
})()

const sample = (
  overrides: {
    scriptInfo?: Record<string, string>
    styles?: Record<string, string>[]
    filePath?: string
  } = {},
): SubtitleFileMetadata => ({
  filePath: overrides.filePath ?? "/work/episode-01.ass",
  scriptInfo: overrides.scriptInfo ?? {},
  styles: overrides.styles ?? [],
})

describe(buildDefaultSubtitleModificationRules.name, () => {
  test("top dialogue styles trigger narrow-margin correction rather than matching OP", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: { PlayResX: "1920", PlayResY: "1080" },
        styles: [
          {
            Name: "Top Secondary Dialog 1080P",
            MarginL: "10",
            MarginR: "10",
          },
        ],
      }),
    ])
    expect(
      rules.find((rule) => rule.type === "setStyleFields"),
    ).toMatchObject({
      ignoredStyleNameWords: expect.arrayContaining([
        "op",
        "ed",
        "ncop",
        "nced",
        "opr",
        "edtl",
        "opkara",
      ]),
      fields: {
        MarginL: "200",
        MarginR: "200",
        MarginV: "90",
      },
    })
  })
  test("always emits a setScriptInfo rule pinning ScriptType to v4.00+", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample(),
    ])
    expect(rules).toContainEqual({
      type: "setScriptInfo",
      key: "ScriptType",
      value: "v4.00+",
    })
  })

  test("adds a YCbCr Matrix correction when any file has TV.601 outside SD-DVD resolutions", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: {
          "YCbCr Matrix": "TV.601",
          PlayResX: "1920",
          PlayResY: "1080",
        },
      }),
    ])
    expect(rules).toContainEqual({
      type: "setScriptInfo",
      key: "YCbCr Matrix",
      value: "TV.709",
    })
  })

  test("does not touch YCbCr Matrix on a 640x480 SD source where TV.601 is correct", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: {
          "YCbCr Matrix": "TV.601",
          PlayResX: "640",
          PlayResY: "480",
        },
      }),
    ])
    expect(rules).not.toContainEqual(
      expect.objectContaining({
        type: "setScriptInfo",
        key: "YCbCr Matrix",
      }),
    )
  })

  test("computes MarginV from PlayResY and writes it via setStyleFields with the ignored-names regex", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: { PlayResX: "1920", PlayResY: "1080" },
      }),
    ])
    const styleRule = rules.find(
      (rule) => rule.type === "setStyleFields",
    )
    expect(styleRule).toMatchObject({
      type: "setStyleFields",
      // 1080/1080*90 = 90.
      fields: { MarginV: "90" },
      ignoredStyleNamesRegexString:
        "signs?|opening|ending|credits?|on[ _-]*screen",
      ignoredStyleNameWords: expect.arrayContaining([
        "op",
        "ed",
        "ncop",
        "nced",
        "opr",
        "edtl",
        "opkara",
      ]),
    })
  })

  test("scales MarginV proportionally for sub-1080p sources", () => {
    const rules = buildDefaultSubtitleModificationRules([
      // 720/1080*90 = 60.
      sample({
        scriptInfo: { PlayResX: "1280", PlayResY: "720" },
      }),
    ])
    const styleRule = rules.find(
      (rule) => rule.type === "setStyleFields",
    )
    expect(styleRule).toMatchObject({
      type: "setStyleFields",
      fields: { MarginV: "60" },
    })
  })

  test("adds horizontal margins when any non-ignored style has MarginL/R below the threshold", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: { PlayResX: "1920", PlayResY: "1080" },
        styles: [
          { Name: "Default", MarginL: "0", MarginR: "0" },
        ],
      }),
    ])
    const styleRule = rules.find(
      (rule) => rule.type === "setStyleFields",
    )
    expect(styleRule).toMatchObject({
      type: "setStyleFields",
      fields: {
        // 200/1920*1920 = 200.
        MarginL: "200",
        MarginR: "200",
        MarginV: "90",
      },
    })
  })

  test("ignores narrow-margin styles whose Name matches the ignored-styles regex (sign/song)", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: { PlayResX: "1920", PlayResY: "1080" },
        styles: [
          // The narrow margin here would normally trigger an MarginL/R rule,
          // but "Signs" matches the ignored-name regex so it shouldn't count.
          { Name: "Signs", MarginL: "0", MarginR: "0" },
        ],
      }),
    ])
    const styleRule = rules.find(
      (rule) => rule.type === "setStyleFields",
    )
    expect(styleRule?.fields).not.toHaveProperty("MarginL")
    expect(styleRule?.fields).not.toHaveProperty("MarginR")
  })

  test("treats missing PlayResX/Y as 1920x1080 defaults", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({ scriptInfo: {} }),
    ])
    const styleRule = rules.find(
      (rule) => rule.type === "setStyleFields",
    )
    expect(styleRule).toMatchObject({
      type: "setStyleFields",
      fields: { MarginV: "90" },
    })
  })

  test("returns a usable rule set even when given an empty metadata array", () => {
    const rules = buildDefaultSubtitleModificationRules([])
    expect(rules.length).toBeGreaterThan(0)
    expect(rules[0]).toEqual({
      type: "setScriptInfo",
      key: "ScriptType",
      value: "v4.00+",
    })
  })

  // Song style names from the anime library that the 2026-10-24 word list
  // missed, so a default pass gave them dialogue margins and stacked lyric
  // lines landed on one row.
  test.each([
    "Lyric",
    "Chorus",
    "Romanji",
    "songj",
    "songjp",
    "Neo OE",
    "Neo OR",
    "Neo EE",
    "Neo ER",
    "Neo EE2",
    "Neo EE - kara blue",
    "neo shadow ER",
    "Lyrics ENG",
    "Lyrics JPN - 2",
    "LyricsE",
    "Lyrics Romaji",
    "Insert English",
    "Insert-4 Eng",
    "knk_insert rom",
    "Inserts",
    "INS-ITA",
    "INS-kara2",
    "Ep0 INS",
    "Insert Romanji",
    "Romaji-Echo",
    "i2Romaji",
    "DARKBLUE (Romaji)",
    "insert song kara",
    "kara_english",
    "karakoee",
    "DuetENG",
    "MutsuNonDuetROM",
    "songe",
    "songeng",
    "engsong",
    "Re:Zero Insert Romanji Ep5",
  ])("the default rule protects song style %s", (styleName) => {
    expect(isDefaultIgnoredStyleName(styleName)).toBe(true)
  })

  test.each([
    "Default",
    "Default-alt",
    "Neo Default",
    "Neo Italics_Top",
    "Top",
    "Main",
    "Narrator",
    "Flashback",
    "Dressing Room",
    "Romeo Takara",
    "Insertion Point",
    "Order",
    "Career",
    "Errand",
  ])("the default rule still gives dialogue style %s the default margins", (styleName) => {
    expect(isDefaultIgnoredStyleName(styleName)).toBe(false)
  })

  test("narrow song styles do not trigger the horizontal-margin correction", () => {
    const rules = buildDefaultSubtitleModificationRules([
      sample({
        scriptInfo: { PlayResX: "1920", PlayResY: "1080" },
        styles: [
          {
            Name: "Neo Default",
            MarginL: "200",
            MarginR: "200",
          },
          { Name: "Neo OE", MarginL: "30", MarginR: "30" },
          {
            Name: "Lyrics ENG",
            MarginL: "0",
            MarginR: "0",
          },
          {
            Name: "Insert English",
            MarginL: "31",
            MarginR: "31",
          },
        ],
      }),
    ])
    const styleRule = rules.find(
      (rule) => rule.type === "setStyleFields",
    )
    expect(styleRule?.fields).not.toHaveProperty("MarginL")
    expect(styleRule?.fields).not.toHaveProperty("MarginR")
  })
})

import { describe, expect, test } from "vitest"
import { getExtractedSubtitleLanguage } from "./extractedSubtitleLanguage.js"

describe(getExtractedSubtitleLanguage.name, () => {
  test("reads the language extraction wrote", () => {
    expect(
      getExtractedSubtitleLanguage(
        "/work/EXTRACTED-SUBTITLES/Episode 01/track4.jpn.name-RnVsbA.ass",
      ),
    ).toBe("jpn")
  })

  test("reads it when the file is forced and unnamed", () => {
    expect(
      getExtractedSubtitleLanguage(
        "/work/EXTRACTED-SUBTITLES/Episode 01/track5.ger.forced.sup",
      ),
    ).toBe("ger")
  })

  test("restores nothing for an undefined language", () => {
    expect(
      getExtractedSubtitleLanguage(
        "/work/EXTRACTED-SUBTITLES/Episode 01/track3.und.ass",
      ),
    ).toBeUndefined()
  })

  test("ignores a hand-named sidecar file", () => {
    expect(
      getExtractedSubtitleLanguage(
        "/work/The.Art.of.War.srt",
      ),
    ).toBeUndefined()
  })

  test("ignores a track pattern in the folder name", () => {
    expect(
      getExtractedSubtitleLanguage(
        "/work/track1.jpn.cut/Episode 01.ass",
      ),
    ).toBeUndefined()
  })
})

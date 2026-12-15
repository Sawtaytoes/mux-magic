import { describe, expect, test } from "vitest"
import { getIsForcedSubtitleFile } from "./forcedSubtitleFiles.js"

describe(getIsForcedSubtitleFile.name, () => {
  test("reads the segment that extraction writes", () => {
    expect(
      getIsForcedSubtitleFile(
        "/work/EXTRACTED-SUBTITLES/Episode 01/track3.eng.name-U2lnbnM.forced.ass",
      ),
    ).toBe(true)
  })

  test("reads a sidecar file named the Plex way", () => {
    expect(
      getIsForcedSubtitleFile("/work/Movie.eng.Forced.srt"),
    ).toBe(true)
  })

  test("is false for a file with no forced segment", () => {
    expect(
      getIsForcedSubtitleFile(
        "/work/EXTRACTED-SUBTITLES/Episode 01/track2.eng.name-RnVsbA.ass",
      ),
    ).toBe(false)
  })

  test("ignores the word in a folder name", () => {
    expect(
      getIsForcedSubtitleFile(
        "/work/Show.forced.edition/Episode 01/track2.eng.ass",
      ),
    ).toBe(false)
  })

  test("ignores the word inside a longer segment", () => {
    expect(
      getIsForcedSubtitleFile(
        "/work/Unforced Love.track2.eng.ass",
      ),
    ).toBe(false)
  })
})

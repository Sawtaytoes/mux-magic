import { describe, expect, test, vi } from "vitest"
import { getIsForcedSubtitleFile } from "../tools/forcedSubtitleFiles.js"

vi.unmock("./extractSubtitleTracks.js")

const { buildOutputFilePath } = await import(
  "./extractSubtitleTracks.js"
)

const buildSignsPath = (isForced?: boolean) =>
  buildOutputFilePath({
    filePath: "/work/Episode 01.mkv",
    outputFolderName: "EXTRACTED-SUBTITLES",
    track: {
      codec_id: "S_TEXT/ASS",
      isForced,
      languageCode: "eng",
      trackId: 3,
      trackName: "Signs & Songs [Starbez]",
    },
  })

describe("buildOutputFilePath", () => {
  test("marks a forced track's file so the merge can restore the flag", () => {
    const signsPath = buildSignsPath(true)

    expect(signsPath).toMatch(
      /\/EXTRACTED-SUBTITLES\/Episode 01\/track3\.eng\.name-[A-Za-z0-9_-]+\.forced\.ass$/,
    )
    expect(getIsForcedSubtitleFile(signsPath)).toBe(true)
  })

  test("adds no forced segment for an unforced track", () => {
    const signsPath = buildSignsPath(false)

    expect(signsPath).toMatch(
      /\/track3\.eng\.name-[A-Za-z0-9_-]+\.ass$/,
    )
    expect(getIsForcedSubtitleFile(signsPath)).toBe(false)
  })

  test("adds no forced segment when the flag is unknown", () => {
    expect(
      getIsForcedSubtitleFile(buildSignsPath(undefined)),
    ).toBe(false)
  })
})

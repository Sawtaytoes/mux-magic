import { describe, expect, test, vi } from "vitest"
import {
  encodeSubtitleTrackName,
  normalizeSubtitleTrackName,
} from "../tools/subtitleTrackNames.js"

vi.unmock("./mergeSubtitlesMkvMerge.js")

const { buildSubtitleSourceArgs } = await import(
  "./mergeSubtitlesMkvMerge.js"
)

const pathForTrackName = (trackName: string) =>
  `Episode 01.track3.eng.${encodeSubtitleTrackName(
    normalizeSubtitleTrackName(trackName),
  )}.ass`

describe("buildSubtitleSourceArgs", () => {
  test("passes a path through untouched when it carries no name", () => {
    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: ["Episode 01.track3.eng.ass"],
      }),
    ).toEqual(["Episode 01.track3.eng.ass"])
  })

  test("emits --track-name before the file it applies to", () => {
    const subtitleFilePath = pathForTrackName(
      "Full Subtitles [koala]",
    )

    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: [subtitleFilePath],
      }),
    ).toEqual([
      "--track-name",
      "0:Full Subtitles [koala]",
      subtitleFilePath,
    ])
  })

  test("restores a name containing a path separator", () => {
    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: [
          pathForTrackName(
            "Signs/Songs/NEPs [iKaos/corre/moi15moi]",
          ),
        ],
      })[1],
    ).toBe("0:Signs & Songs [iKaos/corre/moi15moi]")
  })

  test("keeps an unattributed edit marker", () => {
    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: [
          pathForTrackName(
            "Full Subtitles [MTBB Modified]",
          ),
        ],
      })[1],
    ).toBe("0:Full Subtitles [MTBB] (edited)")
  })

  test("keeps the credited editor", () => {
    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: [
          pathForTrackName(
            "Full Subtitles [Chihiro (ed. Kametsu)]",
          ),
        ],
      })[1],
    ).toBe("0:Full Subtitles [Chihiro] (edited by Kametsu)")
  })

  test("names each file in a multi-track merge", () => {
    const dialoguePath = pathForTrackName(
      "Dialogue [koala]",
    )
    const signsPath = pathForTrackName(
      "Signs & Songs [koala]",
    )

    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: [dialoguePath, signsPath],
      }),
    ).toEqual([
      "--track-name",
      "0:Full Subtitles [koala]",
      dialoguePath,
      "--track-name",
      "0:Signs & Songs [koala]",
      signsPath,
    ])
  })

  test("applies an offset to every subtitle file, not only the first", () => {
    const dialoguePath = pathForTrackName(
      "Dialogue [koala]",
    )
    const signsPath = pathForTrackName(
      "Signs & Songs [koala]",
    )

    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 1001,
        subtitlesFilesPaths: [dialoguePath, signsPath],
      }),
    ).toEqual([
      "--sync",
      "-1:1001",
      "--track-name",
      "0:Full Subtitles [koala]",
      dialoguePath,
      "--sync",
      "-1:1001",
      "--track-name",
      "0:Signs & Songs [koala]",
      signsPath,
    ])
  })

  test("applies a negative offset to an unnamed file", () => {
    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: -250,
        subtitlesFilesPaths: ["Episode 01.track3.eng.ass"],
      }),
    ).toEqual([
      "--sync",
      "-1:-250",
      "Episode 01.track3.eng.ass",
    ])
  })

  test("adds no sync for a zero offset", () => {
    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 0,
        subtitlesFilesPaths: ["Episode 01.track3.eng.ass"],
      }),
    ).toEqual(["Episode 01.track3.eng.ass"])
  })

  test("rounds a fractional offset, which mkvmerge rejects", () => {
    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 798.633333,
        subtitlesFilesPaths: ["Episode 01.track3.eng.ass"],
      }),
    ).toEqual([
      "--sync",
      "-1:799",
      "Episode 01.track3.eng.ass",
    ])
  })

  test("restores the forced flag on the file that carries it", () => {
    const dialoguePath = pathForTrackName(
      "Full Subtitles [Starbez]",
    )
    const signsPath = pathForTrackName(
      "Signs & Songs [Starbez]",
    ).replace(/\.ass$/, ".forced.ass")

    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 1001,
        subtitlesFilesPaths: [dialoguePath, signsPath],
      }),
    ).toEqual([
      "--sync",
      "-1:1001",
      "--track-name",
      "0:Full Subtitles [Starbez]",
      dialoguePath,
      "--sync",
      "-1:1001",
      "--track-name",
      "0:Signs & Songs [Starbez]",
      "--forced-display-flag",
      "0:1",
      signsPath,
    ])
  })

  test("flags a sidecar file named the Plex way", () => {
    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: ["Movie.eng.forced.srt"],
      }),
    ).toEqual([
      "--forced-display-flag",
      "0:1",
      "Movie.eng.forced.srt",
    ])
  })

  test("restores each extracted file's own language", () => {
    const englishPath =
      "/work/EXTRACTED-SUBTITLES/Episode 01/track2.eng.ass"
    const japanesePath =
      "/work/EXTRACTED-SUBTITLES/Episode 01/track3.jpn.forced.ass"

    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 1001,
        subtitlesFilesPaths: [englishPath, japanesePath],
      }),
    ).toEqual([
      "--sync",
      "-1:1001",
      "--language",
      "0:eng",
      englishPath,
      "--sync",
      "-1:1001",
      "--language",
      "0:jpn",
      "--forced-display-flag",
      "0:1",
      japanesePath,
    ])
  })

  test("orders every per-file option before a named, forced file", () => {
    const signsPath =
      "/work/EXTRACTED-SUBTITLES/Episode 01/track3.jpn.".concat(
        encodeSubtitleTrackName("Signs & Songs [Starbez]"),
        ".forced.ass",
      )

    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 1001,
        subtitlesFilesPaths: [signsPath],
      }),
    ).toEqual([
      "--sync",
      "-1:1001",
      "--language",
      "0:jpn",
      "--track-name",
      "0:Signs & Songs [Starbez]",
      "--forced-display-flag",
      "0:1",
      signsPath,
    ])
  })

  test("leaves an undefined language to the fallback", () => {
    expect(
      buildSubtitleSourceArgs({
        subtitlesFilesPaths: [
          "/work/EXTRACTED-SUBTITLES/Episode 01/track3.und.ass",
        ],
      }),
    ).toEqual([
      "/work/EXTRACTED-SUBTITLES/Episode 01/track3.und.ass",
    ])
  })

  test("adds no sync for an offset that rounds to zero", () => {
    expect(
      buildSubtitleSourceArgs({
        offsetInMilliseconds: 0.4,
        subtitlesFilesPaths: ["Episode 01.track3.eng.ass"],
      }),
    ).toEqual(["Episode 01.track3.eng.ass"])
  })
})

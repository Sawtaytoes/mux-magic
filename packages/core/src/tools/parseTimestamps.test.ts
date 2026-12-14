import { describe, expect, test } from "vitest"
import {
  convertSubSecondsToMilliseconds,
  convertTimecodeToMilliseconds,
} from "./parseTimestamps.js"

describe(convertTimecodeToMilliseconds.name, () => {
  test("reads two-digit centiseconds as a fraction of a second", () => {
    expect(
      convertTimecodeToMilliseconds("00:00:19.93"),
    ).toBeCloseTo(19_930)
  })

  test("reads nanosecond precision as a fraction of a second", () => {
    expect(
      convertTimecodeToMilliseconds("00:22:52.037000000"),
    ).toBeCloseTo(1_372_037)
  })

  test("keeps a sub-millisecond remainder", () => {
    expect(
      convertTimecodeToMilliseconds("00:00:00.798633333"),
    ).toBeCloseTo(798.633333)
  })

  test("reads a timecode with no fraction", () => {
    expect(convertTimecodeToMilliseconds("01:02:03")).toBe(
      3_723_000,
    )
  })
})

describe(convertSubSecondsToMilliseconds.name, () => {
  test("reads a single digit as tenths", () => {
    expect(
      convertSubSecondsToMilliseconds("5"),
    ).toBeCloseTo(500)
  })

  test("returns zero for a missing fraction", () => {
    expect(convertSubSecondsToMilliseconds(undefined)).toBe(
      0,
    )
  })
})

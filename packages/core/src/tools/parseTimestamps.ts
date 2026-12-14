/** Example Timestamp: "_00_01_31_799" */
export const parseMediaFileChapterTimestamp = (
  chapterTimestamp: string,
) => {
  const [hours, minutes, seconds, milliseconds] =
    chapterTimestamp
      .split("_")
      .slice(1)
      .map((timeValue) => Number(timeValue || ""))

  return (
    hours * 60 * 60 * 1000 +
    minutes * 60 * 1000 +
    seconds * 1000 +
    milliseconds
  )
}

// The digits after the point are a decimal fraction of a second, at any
// precision: ".93" is 930 ms and ".037000000" is 37 ms. Reading them as
// an integer and dividing by 1000 until it fell under 1000 made ".93"
// 93 ms.
export const convertSubSecondsToMilliseconds = (
  subSeconds: string | undefined,
): number =>
  subSeconds ? Number(`0.${subSeconds}`) * 1000 : 0

/** Example Timestamps: "00:22:52.037000000" and "00:00:19.93" */
export const convertTimecodeToMilliseconds = (
  timecode: string,
) => {
  const [timecodeWithoutMilliseconds, subSeconds] =
    timecode.split(".")

  const [hours, minutes, seconds] =
    timecodeWithoutMilliseconds
      .split(":")
      .map((timeValue) => Number(timeValue || ""))

  const milliseconds =
    convertSubSecondsToMilliseconds(subSeconds)

  return (
    hours * 60 * 60 * 1000 +
    minutes * 60 * 1000 +
    seconds * 1000 +
    milliseconds
  )
}

import { basename } from "node:path"

// A standalone subtitle file has no forced flag, so the flag rides in the
// filename as a `.forced.` segment, the same convention Plex and Jellyfin
// read from sidecar files (`Movie.eng.forced.srt`). Extraction writes it
// for a forced track, and the merge sets the flag back from it.
export const forcedSubtitleSegment = "forced"

// Only the file's own name counts. A folder named after the video could
// contain the word, and that must not flag the track.
export const getIsForcedSubtitleFile = (
  subtitleFilePath: string,
) =>
  basename(subtitleFilePath)
    .split(".")
    .slice(0, -1)
    .some(
      (segment) =>
        segment.toLowerCase() === forcedSubtitleSegment,
    )

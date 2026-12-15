# 2026-12-14 — A forced subtitle flag survives extraction and merge

- **Status:** Accepted
- **Date:** 2026-12-14
- **Type:** core
- **Supersedes:** —
- **Superseded by:** —
- **Source:** chat session with the owner, 2026-12-14; extends [subtitle track names are provenance](2026-08-21-subtitle-track-names-are-provenance-and-survive-as-base64url.md)

## Decision

`extractSubtitles` writes a `.forced.` segment into the filename of every track that has
the forced flag: `<video>/track<N>.<lang>[.name-<base64url>].forced.<ext>`.
`mergeSubtitlesMkvMerge` (used by `addSubtitles`) emits `--forced-display-flag 0:1` before
each subtitle file whose own filename has a `forced` segment, matched case-insensitively.
The folder path never counts. The merge only sets the flag. A file with no segment adds no
flag argument, so mkvmerge leaves the track unforced.

## Context

Changing one line in an installed episode's dialogue track takes `extractSubtitles`, an edit,
and `addSubtitles`. `addSubtitles` merges with `--no-subtitles`, so it rebuilds **every**
subtitle track, the untouched signs track included. The episode's signs track had
`forced=1`, and it came back with `forced=0`. `fixIncorrectDefaultTracks` handles only the
default flag, and no command set the forced flag. The only fix was a manual `mkvpropedit`.
The owner asked whether Mux-Magic could do this itself.

## What we rejected — DO NOT revert to this

- **Do not drop the flag on the round trip.** That was the behavior before this decision: a
  plain edit of one dialogue line quietly turned off the episode's forced signs track.
- **Do not decide the flag from the track's role.** Setting `forced` on every `Signs & Songs`
  track would write a flag the source never had. A forced flag is a property of the source
  track. It is kept as it was, never inferred.
- **Do not add a separate "set forced" step after the merge.** The flag would then depend on
  the caller remembering it. Carrying it in the filename, like the track name, makes the round
  trip correct by default.
- **Do not match the word anywhere in the path.** The extracted files sit in a folder named
  after the video, and a video name can contain "forced".

## Why

A forced track is how a player shows signs and foreign-language lines when the viewer has
turned subtitles off. Losing the flag hides those lines with no error. The `.forced.` segment
is also the sidecar convention Plex and Jellyfin read (`Movie.eng.forced.srt`). So a
hand-made sidecar file named that way now merges as forced too.

## Evidence

- 2026-12-14: one episode went through `extractSubtitles` → edit → `addSubtitles` →
  `fixIncorrectDefaultTracks`. The signs track came back `default=0, forced=0`. The library
  file had `forced=1`, and `mkvpropedit --edit track:s2 --set flag-forced=1` restored it by hand.
- Owner, 2026-12-14: "huh, I wonder if we can natively build that in".
- mkvmerge v92 with `--track-name "0:Signs & Songs [X]" --forced-display-flag 0:1 b.srt` after
  an unflagged `a.srt`: only track 2 reads `forced_track: true` in `mkvmerge -J`.

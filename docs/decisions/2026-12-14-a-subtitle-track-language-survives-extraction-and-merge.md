# 2026-12-14 — A subtitle track's language survives extraction and merge

- **Status:** Accepted
- **Date:** 2026-12-14
- **Type:** core
- **Supersedes:** —
- **Superseded by:** —
- **Source:** chat session with the owner, 2026-12-14; companion to [a forced subtitle flag survives extraction and merge](2026-12-14-a-forced-subtitle-flag-survives-extraction-and-merge.md)

## Decision

`mergeSubtitlesMkvMerge` (used by `addSubtitles`) emits `--language 0:<code>` before each
subtitle file whose own filename is in `extractSubtitles`' layout,
`track<N>.<lang>[.name-…][.forced].<ext>`, with `<lang>` read from that name. A file named
`und`, or any file in another layout, gets no `--language`. Those tracks keep the old
fallback: after the merge, `defineLanguageForUndefinedTracks` labels each `und` track `eng`.

## Context

`extractSubtitles` has always written the source track's ISO 639-2 code into the filename.
The merge never read it. mkvmerge reads a standalone subtitle file as `und`, and `addSubtitles`
then labeled every `und` subtitle track with the fixed fallback `{ code: "eng" }`, which has
been there since 2023-10-12. A Japanese, German, or Chinese subtitle track that went through
extract → edit → merge came back labeled English. The owner said this should already work.

## What we rejected — DO NOT revert to this

- **Do not label every merged subtitle file with one language.** That is the behavior this
  replaces, and it mislabeled every non-English track on a round trip.
- **Do not read a language from any dot-separated word in a hand-named file.** Many English
  words are ISO 639-2 codes that mkvmerge accepts: `art`, `war`, `may`, `per`, `her`, `tem`. `The.Art.of.War.srt` would
  become an artificial-language track. Only extraction's own `track<N>.<lang>.` layout is
  trusted, because mkvmerge wrote that code from the source track.
- **Do not restore `und` as a language.** An undefined source track keeps the existing
  fallback, so this change does not alter that behavior.

## Why

Players choose subtitle tracks by language. A Japanese track labeled English is offered as
English, and a viewer's language preference picks the wrong track. Nothing reports the
error, so it stays in the library until someone notices.

## Evidence

- The fixed `eng` dates from `193110df` (2023-10-12), which added `subtitleLanguage: "eng"` in
  `src/addSubtitles.ts`. `e6078fa0` renamed that file to `src/mergeTracks.ts`, and `aa9841e9`
  (2023-10-21) changed the spelling to `subtitlesLanguage`. No commit read the language from the
  filename.
- 2026-12-14, real round trip from source with mkvmerge v92: a file with subtitle tracks
  `eng` "Full Subtitles [X]", `jpn` forced "Signs & Songs [X]", and an unnamed `und` track.
  - Extracted: `track1.eng.name-….srt`, `track2.jpn.name-….forced.srt`, `track3.und.srt`.
  - Merged: `eng`, `jpn` forced, `eng`. Names and the forced flag also survived. Before this
    change, the `jpn` track came back `eng`, as the #359 review also found.
- Limitation: only the ISO 639-2 code survives, because extraction records only the
  three-letter code that mkvmerge reports.
  - A BCP 47 variant such as `zh-Hant-HK` comes back as its base language, `chi`.
  - A tag with no ISO 639-2 equivalent, such as `sh`, is reported as `und`. It is extracted as
    `und` and comes back `eng`, as it did before this change.

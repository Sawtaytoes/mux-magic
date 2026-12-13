# 2026-12-13 — Default subtitle rules also protect song style words

- **Status:** Accepted
- **Date:** 2026-12-13
- **Type:** core
- **Supersedes:** —
- **Superseded by:** —
- **Source:** Anime subtitle maintenance, song-style margin survey of 2026-11-29 (shows-ingest)

## Decision

The generated default subtitle rule also protects song styles by whole style-name
words: `lyric`, `lyrics`, `kara`, `karakoee`, `romaji`, `romanji`, `insert`,
`inserts`, `ins`, `chorus`, `duet`, the compact song labels `songe`, `songj`,
`songeng`, `songjp`, and `engsong`, and the opening/ending English/romaji labels
`oe`, `or`, `ee`, and `er`. This extends the word list of
[2026-10-24](2026-10-24-default-subtitle-themes-match-op-ed-words.md), and it keeps
its whole-word matching.

## Context

A default pass gave the dialogue margins (200/200/90 at 1920 x 1080) to every style
that the word list did not know. Many releases stack an English lyric line over a
romaji line with two styles of one alignment and different `MarginV` values, such as
`Neo OE` (20) and `Neo OR` (86). Both got `MarginV` 90, so the pair moved off its
place, onto staff credits, or into one smeared row. A survey of the anime library
found song words in style names of 125 titles.

## What we rejected — DO NOT revert to this

Do not match these words as substrings. `ins`, `or`, `er`, and `kara` occur inside
dialogue names such as `Dressing Room`, `Romeo Takara`, `Narrator`, and `Order`, which
must keep receiving the default margins. Do not drop a song word because it is short;
the short labels `OE`, `OR`, `EE`, and `ER` are how several release groups name their
song styles.

## Why

Theme and song styles keep their authored margins, while ordinary dialogue gets
default margins. Each style that the list misses is a song whose lines a default
pass moves.

## Evidence

The Legendary Hero Is Dead (12 episodes) and Engage Kiss (13 episodes) lost the
place of their stacked opening/ending lines in the library and needed a repair
back to their source margins. The regression tests list the song style names of
the survey that must be protected and the dialogue names that must not be.

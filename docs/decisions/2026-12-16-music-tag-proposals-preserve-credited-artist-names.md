# Music tag proposals preserve credited artist names

- **Status:** Accepted
- **Date:** 2026-12-16
- **Type:** core
- **Supersedes:** In part, [the Picard defaults decision](2026-08-24-the-tagger-reproduces-picard-defaults-exactly.md), only artist spelling in MusicBrainz tag proposals.
- **Superseded by:** —
- **Source:** Authorized credited-name and multiple-artist-ID repair; implementation and regression tests in this change.

## Decision

MusicBrainz tag proposals use each release or track's credited artist names, joined with its exact join phrases. A missing credited name falls back to the resolved artist name. Lookup metadata keeps its existing standardized and translated name settings; explicit punctuation conversion also applies to credited names.

## Context

A credited stage name can be an alias of a differently named artist entity. Substituting the entity name changes a correct performer credit. The tagging repair explicitly requires credited names and every credited artist's ID, rather than the first artist alone.

## What we rejected — DO NOT revert to this

- Substituting standardized entity names for explicit release or track credits in tag proposals.
- Changing the lookup name settings to accomplish that repair.
- Joining several artist IDs into a display string, or silently keeping only the first ID.

## Why

Display credits and artist identity serve different purposes. Keeping the credit and all IDs preserves both. The change affects reviewed proposals; it does not automatically retag or rename an existing library.

## Evidence

- `musicBrainzApi.test.ts` retains the credited name separately from the resolved name and tests punctuation conversion and missing-credit fallback.
- `buildProposedTags.test.ts` verifies credited names, join phrases, and every artist ID.
- `writeAudioTags.test.ts` verifies separate artist-ID values through generated audio files.

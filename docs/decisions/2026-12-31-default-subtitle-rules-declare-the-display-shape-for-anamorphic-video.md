# 2026-12-31 — Default subtitle rules declare the display shape for anamorphic video

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** core
- **Supersedes:** —
- **Superseded by:** —
- **Source:** owner request in chat — *"Did we not apply the 83.<something>% change on this for x-axis scaling? ... It should happen automatically from Mux-Magic."*

## Decision

The default subtitle rules add `LayoutResX` and `LayoutResY` to an ASS script when its
video is anamorphic. `LayoutResY` is the stored height, and `LayoutResX` is that height
times the display aspect ratio. A video stored at 720x480 and shown at 853x480 gets
`LayoutResX: 853` and `LayoutResY: 480`. `ScaleX` is not changed.

The script stays as it is when any of these is true:

- The pixel aspect ratio is within 1% of square.
- The script already has `LayoutResX` or `LayoutResY`.
- A dialogue style already compensates: its `ScaleX` is nearer to storage/display than
  half the distance from there to 100. For 720x480 shown at 853x480, that is between 76.6
  and 92.2. Sign and song styles do not count, because a narrow sign is a design choice.
- The video, its stored size, or its display shape is unknown.

The check runs after all other rules, including user rules, so a rule that sets `ScaleX`
or `LayoutResX` is never corrected a second time.

`applyEmbeddedSubtitleDefaults` reads the video track of the MKV it edits.
`modifySubtitleMetadata` with `hasDefaultRules: true` reads the MKV that
`extractSubtitles` took the file from: `<folder>/<video name>.mkv` for
`<folder>/EXTRACTED-SUBTITLES/<video name>/<track>.ass`. An `.ass` file anywhere else
gets the other default rules and no width correction.

## Context

The subtitles of a DVD show were drawn stretched sideways. The video is stored at 720x480
and shown at 853x480. The script had `PlayResX: 853`, `PlayResY: 480`, `ScaleX: 100`, and
no `LayoutRes` headers. No default rule handled the width.

## What we rejected — DO NOT revert to this

**Setting `ScaleX` to 84 (or 83.33, or 87.5).** It is right only in a player that widens
the glyphs. In a player that does not, the text becomes too narrow.

**Adding `LayoutRes` to a script that already compensates.** It removes the widening that
the `ScaleX` value was chosen to cancel, so a script that looks right becomes too narrow.
Converting such a script (`ScaleX` to 100 plus `LayoutRes`) was also rejected: it rewrites
a file that has no visible defect, and a deliberate narrow style looks the same as
compensation.

**Correcting from `PlayResX`/`PlayResY`.** They do not say how the video is stored.

**A display-size parameter for loose `.ass` files.** Every existing sequence would need an
edit, and the correction would not be automatic. The source MKV is already in a known place.

## Why

libass takes the layout size from `LayoutResX/Y` when both are present, and from the
stored video size when they are not. With a stored size of 720x480 it widens every glyph
by 853/720 = 1.185. `LayoutRes` with the display shape makes that factor 1. A player that
never widens glyphs draws the same result as before, so one file is right in both.

Keeping the stored height changes the width only. Blur and unscaled borders also depend on
the layout size, and they keep their vertical size.

## Evidence

- ffmpeg/libass with `original_size=720x480`, a line whose natural width is 820 px:
  968 px with no `LayoutRes`, 817 px with `LayoutResX: 853` and `LayoutResY: 480`, and
  813 px with `ScaleX: 84` and no `LayoutRes`.
- The finished command on an MKV built by mkvmerge, rendered the same way: a test line goes
  from 516 px to 436 px. The same line at `ScaleX: 84` is 434 px before and after.
- MPC-HC (clsid2, `src/Subtitles/STS.cpp` and `LibassContext.cpp`) also uses `LayoutRes`
  when it is present. A screenshot from MPC-HC of another 853x480 script with `ScaleX: 84`
  measures at its natural width, so that player does widen by 1.185.
- Tests: `addAnamorphicLayoutResolution.test.ts` covers the anamorphic, compensated,
  existing `LayoutRes`, and square-pixel cases, and `matroskaSubtitleHeaders.test.ts`
  covers `DisplayUnit`, crop, and missing sizes.

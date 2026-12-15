# 2026-12-15 — Matroska video keeps its block additions, or the command refuses the file

- **Status:** Accepted
- **Date:** 2026-12-15
- **Type:** core
- **Supersedes:** —
- **Superseded by:** —
- **Source:** owner task, 2026-12-15; extends [mux with mkvmerge, not ffmpeg](2023-10-22-mux-with-mkvmerge-not-ffmpeg.md)
- **Amended:** 2026-12-15, PR #363: `replaceFlacWithPcmAudio` now keeps the mappings instead of refusing; the check reads the Matroska header itself instead of `mkvinfo`; ffmpeg loses `hvcE` only, not `dvcC`

## Decision

A command that writes a Matroska file's video either keeps every Matroska block addition
mapping in the track headers, or it refuses the file before it writes anything. The mappings
are Dolby Vision's `dvcC` / `dvvC`, the enhancement-layer configuration `hvcE`, and any other
`BlockAdditionMapping`.

- **`reorderTracks`** remuxes a Matroska input (`.mkv`, `.mk3d`, `.mka`, `.webm`) with
  `mkvmerge --track-order`, plus `--video-tracks` / `--audio-tracks` / `--subtitle-tracks`
  for a type whose indexes leave tracks out. Other containers (`.mp4`, `.ts`, `.m2ts`,
  `.avi`, `.ogm`) stay on ffmpeg, because mkvmerge cannot write them back.
- **`reorderTracks` always writes video first, then audio, then subtitles,** in both paths.
- **`replaceFlacWithPcmAudio`** on a Matroska input converts only each FLAC track with
  ffmpeg (`-copyts -map 0:a:N -c:a pcm_sXXle`, one `.mka` per track, in the output folder),
  then muxes with mkvmerge: the source without its FLAC tracks, each PCM file in its FLAC
  track's place with that track's language, name, and flags. The `.mka` files are deleted
  afterward. Other containers keep the whole-file ffmpeg remux.
- **Both commands then check the output:** if it has fewer of any mapping than the kept
  source tracks had, the file fails.
- **`mergeOrderedChapters` and `inverseTelecineDiscRips`** write the video through ffmpeg,
  so each refuses a Matroska file that has any block addition mapping, with an error that
  names the mappings. `mergeOrderedChapters` cuts segments with `-ss`/`-to`, whose
  boundaries mkvmerge's `--split parts:` does not reproduce. `inverseTelecineDiscRips`
  re-encodes 8-bit DVD material, which has no Dolby Vision; its refusal is a guard only.

The check reads the Matroska header itself (`getBlockAdditionMappings`): the EBML header,
the Segment's SeekHead, and the Tracks element it names, wherever it is in the file. It reads
a few kilobytes and takes about 20 ms on a 75 GB file.

## Context

ffmpeg (Lavf, 5.1 and 7.1) keeps `dvcC` but drops `hvcE`, the Dolby Vision enhancement-layer
configuration, because it does not know that mapping type; it logs `unknown Block Addition
Mapping type 68766345` (`hvcE`) on read. `reorderTracks` and `replaceFlacWithPcmAudio` both
remuxed whole Matroska files through ffmpeg, so their outputs of profile 7 FEL files lost
`hvcE`. An earlier note said `dvcC` was lost too. That was a misread: `setOnlyFirstTracksAsDefault`
runs mkvpropedit, which can move the Tracks element behind the first cluster, and plain
`mkvinfo` stops at the first cluster, so it printed no tracks at all.

The old ffmpeg arguments of `reorderTracks` were `-map 0`, then `-map -0:a -map -0:s -map
-0:v`, then the listed tracks of each type in the order audio, subtitles, video, so any run
that listed video indexes also moved the video track to the end of the file.

## What we rejected — DO NOT revert to this

- **Do not move Matroska track reordering back to ffmpeg** "for one code path" or because the
  per-type indexes map onto `-map 0:a:N` more directly. ffmpeg drops block additions it does
  not know, and it cannot know every future one.
- **Do not detect the mappings with `mkvmerge --identify`, ffprobe, or plain `mkvinfo`.**
  The first two never report `hvcE`. Plain `mkvinfo` misses every track once mkvpropedit has
  moved the Tracks element, and `mkvinfo --all` reads the whole file. Read the header through
  the SeekHead.
- **Do not let a refusing command fall through to a warning.** A damaged output that looks
  complete is worse than a failed file; the error tells the operator to remux with mkvmerge.

## Why

mkvmerge copies every track header element, including block addition mappings it has never
heard of, while ffmpeg rebuilds the header from what it understands. Only the mkvmerge path can
keep a mapping that a future format adds. The 2023 decision already put track muxing on mkvmerge; `reorderTracks` had been left on ffmpeg because mkvmerge needs absolute track IDs. The IDs now come from the `mkvmerge --identify` result the command already reads to check track counts.

## Evidence

- On a 20-second clip that `mkvmerge --split parts:` cut from a Dolby Vision profile 7 FEL
  file, the old ffmpeg arguments with ffmpeg 7.1 (Lavf 61.7.103) kept `dvcC` and dropped
  `hvcE`, by `mkvinfo`.
- The new `reorderTracks` ran `mkvmerge --video-tracks 0 --audio-tracks 3,1,2,4,5,6 clip.mkv
  --track-order 0:0,0:3,0:1,0:2,0:4,0:5,0:6,0:7`. Its output lists the video track first with
  both `dvcC` and `hvcE`, and the video packet MD5 matches the source.
- The post-remux check fails the old ffmpeg output with `lost Matroska block additions
  (hvcE)`, and `replaceFlacWithPcmAudio` refuses the clip with `it has Matroska block
  additions (dvcC, hvcE)`.
- `mkvinfo` v92 prints `(unknown)` for a mapping type it does not know, and it prints its
  errors on stdout, not stderr; the parser and the probe handle both.
- On a scratch copy whose Tracks element mkvpropedit had moved, plain `mkvinfo` listed 0
  tracks; the header reader found `dvcC` and `hvcE`, and the fixed `reorderTracks` output
  kept both.
- `replaceFlacWithPcmAudio` on a Dolby Vision test file with two FLAC tracks: the output has
  `dvcC` and `hvcE`, identical video packets, decoded audio MD5s identical to the FLAC
  source, and each track's language, name, and flags. Without `-copyts`, ffmpeg shifted each
  PCM track 8 ms early; with it, each track starts where its FLAC track did.
- Pull requests #361 and #363.

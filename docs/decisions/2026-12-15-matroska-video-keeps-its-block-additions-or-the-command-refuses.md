# 2026-12-15 — Matroska video keeps its block additions, or the command refuses the file

- **Status:** Accepted
- **Date:** 2026-12-15
- **Type:** core
- **Supersedes:** —
- **Superseded by:** —
- **Source:** owner task, 2026-12-15; extends [mux with mkvmerge, not ffmpeg](2023-10-22-mux-with-mkvmerge-not-ffmpeg.md)

## Decision

A command that writes a Matroska file's video either keeps every Matroska block addition
mapping in the track headers, or it refuses the file before it writes anything. The mappings
are Dolby Vision's `dvcC` / `dvvC`, the enhancement-layer configuration `hvcE`, and any other
`BlockAdditionMapping`.

- **`reorderTracks`** remuxes a Matroska input (`.mkv`, `.mk3d`, `.mka`, `.webm`) with
  `mkvmerge --track-order`, plus `--video-tracks` / `--audio-tracks` / `--subtitle-tracks`
  for a type whose indexes leave tracks out. After the remux it reads the mappings of the
  source and of the output with `mkvinfo` and fails the file if the output has fewer. Other
  containers (`.mp4`, `.ts`, `.m2ts`, `.avi`, `.ogm`) stay on ffmpeg, because mkvmerge
  cannot write them back.
- **`reorderTracks` always writes video first, then audio, then subtitles,** in both paths.
- **`replaceFlacWithPcmAudio`, `mergeOrderedChapters`, and `inverseTelecineDiscRips`**
  write the video through ffmpeg, so each refuses a Matroska file that has any block
  addition mapping, with an error that names the mappings.

`mkvmerge --identify` does not report block addition mappings. `mkvinfo` without
`--verbose` does, and it stops at the first cluster, so the check takes well under a second
on a file of any size.

## Context

A `reorderTracks` run on a Dolby Vision profile 7 FEL UHD rip wrote an output with no `dvcC`
and no `hvcE`, so a player could no longer see the enhancement layer. `mkvmerge
--track-order` on the same file kept both. The old ffmpeg arguments were `-map 0`, then
`-map -0:a -map -0:s -map -0:v`, then the listed tracks of each type in the order audio,
subtitles, video, so any run that listed video indexes also moved the video track to the end
of the file.

## What we rejected — DO NOT revert to this

- **Do not move Matroska track reordering back to ffmpeg** "for one code path" or because the
  per-type indexes map onto `-map 0:a:N` more directly. ffmpeg drops block additions it does
  not know, and it cannot know every future one.
- **Do not detect Dolby Vision with `mkvmerge --identify` or `codec_private_data`.** Neither
  reports the mappings. Read them from `mkvinfo`.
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
- Pull request #361.

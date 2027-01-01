# Decision Log

An **append-only** record of settled decisions for this codebase — especially the ones a human explicitly corrected ("no, that's wrong — do it this way"). Its job is to stop the nightly cycle of an agent silently reverting a choice that was already made and paid for.

If you are an agent: skim this index at the start of any non-trivial task. Before redesigning a feature, deleting something that looks unused, "simplifying" an API shape, or renaming something — **check whether a decision already covers it.** If one does, follow it. See [AGENTS.md](../../AGENTS.md) for the standing rule.

## How this log works

- **One decision per file**, named `YYYY-MM-DD-kebab-slug.md`. The date is **when the decision was made** (commit / PR / chat date), not when the file was written — so the log reads as a timeline and you can see when we changed our minds.
- Every file has a **"What we rejected — DO NOT revert to this"** section. That is the load-bearing part: it names the approach you must not drift back toward.
- **Append-only.** We never delete or rewrite a decision. New information becomes a new file.
- **Supersession, never deletion.** When a later decision overrides an earlier one:
  - The old file stays. Its `Status` becomes `Superseded by [link]` and a `> [!WARNING]` callout goes at the top pointing forward ("this used to be the decision, now it's X").
  - The new file carries a `Supersedes: [link]` line back to the old one.
  - This two-way trail is the whole point: an agent that lands on the stale decision is routed to the current one instead of re-implementing the old thing.
- Start a new file from [TEMPLATE.md](TEMPLATE.md).

## Index (newest first)

| Date decided | Decision | Area | Status |
| --- | --- | --- | --- |
| 2026-12-31 | [Default subtitle rules declare the display shape for anamorphic video](2026-12-31-default-subtitle-rules-declare-the-display-shape-for-anamorphic-video.md) | core | Accepted |
| 2026-12-16 | [Music tag proposals preserve credited artist names](2026-12-16-music-tag-proposals-preserve-credited-artist-names.md) | core | Accepted |
| 2026-12-15 | [Matroska video keeps its block additions, or the command refuses the file](2026-12-15-matroska-video-keeps-its-block-additions-or-the-command-refuses.md) | core | Accepted |
| 2026-12-14 | [A subtitle track's language survives extraction and merge](2026-12-14-a-subtitle-track-language-survives-extraction-and-merge.md) | core | Accepted |
| 2026-12-14 | [A forced subtitle flag survives extraction and merge](2026-12-14-a-forced-subtitle-flag-survives-extraction-and-merge.md) | core | Accepted |
| 2026-12-13 | [Default subtitle rules also protect song style words](2026-12-13-default-subtitle-themes-also-match-song-words.md) | core | Accepted |
| 2026-12-07 | [VRT captures at the default four pages](2026-12-07-vrt-captures-at-the-default-four-pages.md) | infra | Accepted |
| 2026-11-23 | [MakeMKV is pinned to 1.18.4, a crash fails the job, and MakeMKV never phones home](2026-11-23-makemkv-is-pinned-to-1-18-4-and-never-phones-home.md) | infra | Accepted |
| 2026-11-14 | [Core writes check every path against the allowed roots](2026-11-14-core-writes-check-every-path-against-the-allowed-roots.md) | core | Accepted |
| 2026-11-13 | [The API uses the shared Charcuterie write guard](2026-11-13-the-api-uses-the-shared-charcuterie-write-guard.md) | server/api | Accepted |
| 2026-11-13 | [Browser writes are same-origin, and file changes stay under the allowed roots](2026-11-13-browser-writes-are-same-origin-and-file-changes-stay-under-allowed-roots.md) | server/api | Superseded in part by [2026-11-13](2026-11-13-the-api-uses-the-shared-charcuterie-write-guard.md) and [2026-11-14](2026-11-14-core-writes-check-every-path-against-the-allowed-roots.md) |
| 2026-11-13 | [File cleanup deletes only what it has confirmed](2026-11-13-file-cleanup-deletes-only-what-it-has-confirmed.md) | core | Accepted |
| 2026-10-24 | [Default subtitle themes match OP/ED words](2026-10-24-default-subtitle-themes-match-op-ed-words.md) | core | Accepted |
| 2026-10-23 | [Newgrounds is a standalone artwork search provider](2026-10-23-newgrounds-is-a-standalone-artwork-search-provider.md) | core | Accepted |
| 2026-10-23 | [VGMdb is a standalone artwork search provider](2026-10-23-vgmdb-is-a-standalone-artwork-search-provider.md) | core | Accepted |
| 2026-10-23 | [Bandcamp artwork reads the artist's own pages, not search](2026-10-23-bandcamp-artwork-reads-the-artists-own-pages-not-search.md) | core | Accepted |
| 2026-10-23 | [SoundCloud artwork comes from oEmbed, by page URL](2026-10-23-soundcloud-artwork-comes-from-oembed-by-page-url.md) | core | Accepted |
| 2026-09-29 | [Every provider read is network-first, and a cache fallback is reported](2026-09-29-every-provider-read-is-network-first-and-a-cache-fallback-is-reported.md) | core / api / web | Accepted |
| 2026-09-29 | [The agent redeploys, after confirming no job is live](2026-09-29-the-agent-redeploys-after-confirming-no-job-is-live.md) | process | Accepted |
| 2026-09-25 | [VRT shoots every Storybook story in both schemes](2026-09-25-vrt-shoots-every-storybook-story-in-both-schemes.md) | infra / web | Accepted; its one-page concurrency is superseded by [2026-12-07](2026-12-07-vrt-captures-at-the-default-four-pages.md) |
| 2026-09-25 | [`scaleResolution` moves the geometry, not just the PlayRes keys](2026-09-25-scale-resolution-moves-the-geometry-not-just-the-playres-keys.md) | core | Accepted |
| 2026-09-22 | [The `tsx` source condition is private to this repo](2026-09-22-the-tsx-source-condition-is-private-to-this-repo.md) | infra | Accepted |
| 2026-09-17 | [Every `tsx` entry point resolves workspace packages from source](2026-09-17-tsx-entry-points-resolve-workspace-packages-from-source.md) | infra | Accepted |
| 2026-09-16 | [A skipped test is a defect, and the suites report zero](2026-09-16-a-skipped-test-is-a-defect-and-the-suites-report-zero.md) | web / e2e | Accepted |
| 2026-09-16 | [A TV episode pairs by the number in its filename, not by sort order](2026-09-16-a-tv-episode-pairs-by-the-number-in-its-filename-not-by-sort-order.md) | core / api / cli | Accepted |
| 2026-09-16 | [A recursive copy goes through `aclSafeCopyFile`, never `fs.cp`](2026-09-16-a-recursive-copy-goes-through-aclsafecopyfile-never-fs-cp.md) | core / tools | Accepted |
| 2026-09-09 | [DVDCompare film pages fall back to the Wayback Machine](2026-09-09-dvdcompare-film-pages-fall-back-to-the-wayback-machine.md) | core | Accepted |
| 2026-09-08 | [A Discogs cover must be square, and a title check must not compare nothing](2026-09-08-a-discogs-cover-must-be-square-and-a-title-check-must-not-compare-nothing.md) | core | Accepted |
| 2026-09-08 | [Discogs joins the cover-art chain by identifier, and iTunes must confirm a match](2026-09-08-discogs-joins-the-cover-art-chain-by-identifier-and-itunes-must-confirm-a-match.md) | core | Accepted |
| 2026-09-05 | [Mux Magic writes cover art, and iTunes joins the provider chain](2026-09-05-mux-magic-writes-cover-art-and-itunes-joins-the-provider-chain.md) | core / api / web | Accepted |
| 2026-09-05 | [DVDCompare reads go through the provider cache, and an outage serves the stale entry](2026-09-05-dvdcompare-reads-go-through-the-provider-cache-and-an-outage-serves-the-stale-entry.md) | core | Superseded in part by [2026-09-29](2026-09-29-every-provider-read-is-network-first-and-a-cache-fallback-is-reported.md) |
| 2026-09-03 | [Disc analysis runs at `--minlength=10`, not 60](2026-09-03-disc-analysis-minimum-title-length-drops-to-10-seconds.md) | core / cli / api / web | Accepted |
| 2026-09-03 | [Bulk audio tag work stays in the generic editor](2026-09-03-bulk-audio-tag-work-stays-in-the-generic-editor.md) | core / cli / api / web | Accepted |
| 2026-09-03 | [Audio Release Date is copied into Date only when Date is missing](2026-09-03-audio-release-date-is-copied-into-date-only-when-date-is-missing.md) | core / cli / api / web | Superseded |
| 2026-08-29 | [Store AniDB sequels in separate series folders](2026-08-29-anidb-sequels-use-separate-series-folders.md) | naming | Accepted |
| 2026-08-29 | [A release year is shown once](2026-08-29-a-release-year-is-shown-once.md) | core / cli | Accepted |
| 2026-08-28 | [Related anime themes require review](2026-08-28-related-anime-themes-require-review.md) | core / cli | Accepted |
| 2026-08-28 | [Discogs is the third music-release matcher](2026-08-28-discogs-is-the-third-music-release-matcher.md) | core / api / web | Accepted |
| 2026-08-28 | [Automatic music matching tries every provider; specific matchers own release selection](2026-08-28-auto-music-matching-tries-every-provider-and-specific-matchers-own-release-lookup.md) | core / api / web | Accepted |
| 2026-08-27 | [Assert every `/opt/makemkv` binary you actually run; the transplant is not fully self-contained (and read rip-deck's Dockerfile first)](2026-08-27-the-makemkv-transplant-is-not-self-contained-mmccextr-is-musl.md) | infra | Accepted |
| 2026-08-24 | [The bulk tag command and the reviewed per-file write stay separate](2026-08-24-the-bulk-tag-command-and-the-reviewed-write-are-separate.md) | core / server/api / web | Accepted |
| 2026-08-24 | [The tagger's defaults reproduce Picard exactly, and re-tagging a filed album is a no-op](2026-08-24-the-tagger-reproduces-picard-defaults-exactly.md) | core / web | Superseded in part by [credited artist names](2026-12-16-music-tag-proposals-preserve-credited-artist-names.md) |
| 2026-08-24 | [Provider responses cache in SQLite, and the cache is disposable](2026-08-24-provider-responses-cache-in-sqlite.md) | core | Superseded in part by [2026-09-29](2026-09-29-every-provider-read-is-network-first-and-a-cache-fallback-is-reported.md) |
| 2026-08-21 | [Subtitle track names are provenance and survive extraction as base64url](2026-08-21-subtitle-track-names-are-provenance-and-survive-as-base64url.md) | core | Accepted |
| 2026-08-21 | [Hide `exited` jobs by default, and lay the jobs view out as a grid](2026-08-21-exited-jobs-are-hidden-by-default-and-the-jobs-view-is-a-grid.md) | web | Accepted |
| 2026-08-21 | [The summary trailer and the UNNAMED-FEATURES/ bucket are one feature](2026-08-21-the-summary-trailer-and-the-unnamed-bucket-are-one-feature.md) | core / web | Accepted |
| 2026-08-21 | [Every NSF-family command emits the same summary trailer](2026-08-21-nsf-siblings-emit-the-same-summary-trailer.md) | core / web | Superseded |
| 2026-08-20 | [Every picker is a `Listbox`; the native `Select` is a hatch we have never needed](2026-08-20-every-picker-is-a-listbox-never-a-native-select.md) | web | Accepted |
| 2026-08-13 | [Disc analysis runs at `--minlength=60`, not 0](2026-08-13-disc-analysis-minimum-title-length-is-60-seconds.md) | core / cli / api | Superseded by [2026-09-03](2026-09-03-disc-analysis-minimum-title-length-drops-to-10-seconds.md) |
| 2026-08-13 | [Agents merge their own PRs as soon as CI is green](2026-08-13-agents-merge-their-own-prs-when-ci-is-green.md) | process | Accepted; its redeploy carve-out is superseded by [2026-09-29](2026-09-29-the-agent-redeploys-after-confirming-no-job-is-live.md) |
| 2026-08-13 | [PR/public screenshots use masked, fictional data](2026-08-13-pr-screenshots-use-masked-fake-data.md) | process | Accepted |
| 2026-08-13 | [Sequence groups are flat-only (no parallel-of-sequences)](2026-08-13-groups-are-flat-only-no-parallel-of-sequences.md) | api / web | Known limitation |
| 2026-08-12 | [Confirmed disc-title dispositions are the regression corpus, stored in the backup](2026-08-12-confirmed-dispositions-are-the-regression-corpus.md) | core / web | Accepted |
| 2026-08-12 | [`makemkvcon` is embedded in the image, with a per-spawn `HOME`](2026-08-12-makemkvcon-is-embedded-in-the-image.md) | infra / core | Accepted |
| 2026-08-05 | [`master` merges are gated on green CI by a GitHub ruleset (no bypass)](2026-08-05-master-merges-are-gated-on-ci-by-a-github-ruleset.md) | infra | Accepted |
| 2026-08-05 | [`keepLanguages` never emits a zero-audio file](2026-08-05-keeplanguages-never-emits-zero-audio.md) | core | Accepted |
| 2026-08-05 | [A sequence can be validated before it runs](2026-08-05-sequences-are-validatable-before-running.md) | server/api | Accepted |
| 2026-08-03 | [`master` is the only base branch; the revamp integration branch is retired](2026-08-03-master-is-the-only-base-branch.md) | process | Accepted |
| 2026-07-31 | [The Add Variable picker stays a `menu`, not a `listbox`](2026-07-31-the-add-variable-picker-stays-a-menu.md) | web | Accepted |
| 2026-07-31 | [`Field` owns the control id; `${step.id}-${field.name}` is not a contract](2026-07-31-field-owns-the-control-id.md) | web | Accepted |
| 2026-07-31 | [The overlay layer is `@charcuterie/ui`, not Radix](2026-07-31-the-overlay-layer-is-charcuterie-not-radix.md) | web | Accepted |
| 2026-07-01 | [Production runs the esbuild bundle under node, never tsx](2026-07-01-prod-runs-esbuild-bundle-not-tsx.md) | infra | Accepted |
| 2026-06-30 | [Seekable transcode video player: MSE client + audio-only re-encode, video copied](2026-06-30-seekable-transcode-video-player.md) | web / core / api | Accepted |
| 2026-06-30 | [A special feature is never auto-named without a Plex `-<type>` suffix](2026-06-30-special-features-always-get-plex-type-suffix.md) | core / web | Accepted |
| 2026-06-30 | [cleanupFilename: a colon-space becomes " - " (even after ")")](2026-06-30-cleanup-filename-colon-to-dash.md) | core / tools | Accepted |
| 2026-06-29 | [The CI/lint-enforced conventions are locked too](2026-06-29-enforced-conventions-are-also-locked.md) | process | Accepted |
| 2026-06-12 | [zod/mini migration is BLOCKED — do not retry](2026-06-12-zod-mini-migration-blocked.md) | server/api | Accepted |
| 2026-06-12 | [Container detection uses a positive signal, not `/.dockerenv`](2026-06-12-container-detection-positive-signal.md) | server/api | Accepted |
| 2026-06-12 | [`test()` not `it()`; no redundant arrow return types](2026-06-12-test-not-it-and-no-return-types.md) | process | Accepted |
| 2026-06-12 | [BCP 47 language variants are additive; don't switch to 2-letter codes](2026-06-12-bcp47-language-variants-additive.md) | core | Accepted |
| 2026-05-20 | [Recursion depth defaults: 1 general, 2 for deleteFilesByExtension](2026-05-20-default-recursion-depth-is-1.md) | core / server/api | Accepted |
| 2026-05-19 | [Atomic copy + filesystem move (FICLONE, ZFS-EPERM, no temp on same-volume moves)](2026-05-19-atomic-copy-and-filesystem-move.md) | core / tools | Superseded in part by [2026-11-13](2026-11-13-file-cleanup-deletes-only-what-it-has-confirmed.md) |
| 2026-05-19 | [NSF state lives in the filesystem, not a JSON cache](2026-05-19-nsf-filesystem-is-the-state.md) | core / web | Accepted |
| 2026-05-19 | [Smart Match scoring runs server-side; no client scorer](2026-05-19-smartmatch-scoring-server-side.md) | core / web | Accepted |
| 2026-05-19 | [`convertLosslessToFlac` rejects video containers](2026-05-19-convertlosslesstoflac-rejects-video.md) | core | Accepted |
| 2026-05-19 | [React components must resolve step links, not just `params`](2026-05-19-resolve-step-links-in-react.md) | web | Accepted |
| 2026-05-18 | [Single-process front-door; no WEB_PORT; never mutate index.html](2026-05-18-single-process-front-door.md) | infra | Accepted |
| 2026-05-17 | [Remove HA-specific endpoint; keep generic outbound webhooks](2026-05-17-remove-ha-specific-endpoint.md) | server/api | Accepted |
| 2026-05-17 | [`mergeTracks` renamed to `addSubtitles` (silent shim)](2026-05-17-mergetracks-renamed-addsubtitles.md) | core | Accepted |
| 2026-05-16 | ["Pure functions" means remove mutation, NOT extract env reads](2026-05-16-pure-means-no-mutation.md) | core / process | Accepted |
| 2026-05-16 | [Per-file pipelining is Shape 2 (rxjs operator); no `forEachFiles`](2026-05-16-per-file-pipelining-shape-2.md) | core | Accepted |
| 2026-05-15 | [e2e failures are real; don't dismiss them as flaky](2026-05-15-e2e-is-the-trust-gate.md) | process | Accepted |
| 2026-05-14 | [Name Special Features rename + legacy-name shim (loadable, not selectable)](2026-05-14-name-special-features-rename-and-legacy-shim.md) | core / web | Accepted |
| 2026-05-14 | [A new command must land on all of its wiring surfaces](2026-05-14-new-command-needs-five-wiring-surfaces.md) | web / process | Accepted |
| 2026-05-14 | [`copyFiles`/`moveFiles` generalized; no per-media-type commands](2026-05-14-copyfiles-generalized-no-media-type-commands.md) | core | Accepted |
| 2026-05-14 | [The YAML sequence codec lives in `web`, with a legacy-rename map](2026-05-14-yamlcodec-lives-in-web.md) | web | Accepted |
| 2026-05-13 | [Rebrand: media-tools → mux-magic; `@media-tools` retired](2026-05-13-rebrand-media-tools-to-mux-magic.md) | naming | Accepted |
| 2026-05-13 | [Worker PRs target `feat/mux-magic-revamp`, not `master`](2026-05-13-pr-base-branch-is-feat-branch.md) | process | Superseded by [2026-08-03](2026-08-03-master-is-the-only-base-branch.md) |
| 2026-05-13 | [HA inbound trigger endpoint](2026-05-13-ha-inbound-trigger-endpoint.md) | server/api | **Superseded** |
| 2026-05-12 | [`sourcePath` is the canonical primary-input field name](2026-05-12-sourcepath-canonical-field-name.md) | core | Accepted |
| 2026-05-08 | [Auto-merge PRs when tests + self-check pass](2026-05-08-auto-merge-passing-prs.md) | process | Accepted |
| 2026-05-07 | [Worker session protocol: worktree, push-as-you-go, flip your own row](2026-05-07-worker-session-protocol.md) | process | Accepted |
| 2026-05-07 | ["Update AGENTS.md" means the reference docs; keep the index slim](2026-05-07-update-agents-md-means-reference-docs.md) | process | Accepted |
| 2026-05-07 | [Architecture choices: one stable recommendation; minimize npm deps](2026-05-07-architecture-recommendation-and-minimize-deps.md) | process | Accepted |
| 2024-11-08 | [`enm` (Middle English) is an intentional language code](2024-11-08-enm-language-code-intentional.md) | subtitles | Accepted |
| 2023-10-22 | [Mux/merge tracks with mkvmerge, not ffmpeg](2023-10-22-mux-with-mkvmerge-not-ffmpeg.md) | core | Accepted |
| 2023-10-21 | [Track operations write to a new output folder, never overwrite originals](2023-10-21-track-ops-write-to-new-output-folder.md) | core | Accepted |
| 2023-07-31 | [Plex local-extras suffix tags are the canonical extra-type vocabulary](2023-07-31-plex-extras-suffix-vocabulary.md) | core | Accepted |
| 2023-07-29 | [Probe media with the MediaInfo CLI, not ffprobe](2023-07-29-probe-media-with-mediainfo-not-ffprobe.md) | core | Accepted |
| 2023-07-19 | [The pipeline is built on RxJS Observables](2023-07-19-rxjs-observable-pipeline-backbone.md) | core | Accepted |

> **Dates** are when each decision was *made*, recovered from git committer dates, PR merge dates, and Claude memory-capture dates — not when this file was written. Commit-backed dates are exact; standing-convention dates marked "captured in memory" are a floor (the decision may be slightly older). **Timeline note:** the codebase dates to **2023-07-19** (the original DVDCompare special-features tool, pre-rename); the 2023–2024 records above are pre-Claude decisions recovered from git history. Claude collaboration began around **2026-05-05** (the `media-tools` era) — there is no Claude history from March/April 2026. Related audits live in [docs/audits/](../audits/) (v1.0.0 parity delta, decisions-vs-implementation, pre-rename domain dig). If you make a decision that isn't here, add it from [TEMPLATE.md](TEMPLATE.md).

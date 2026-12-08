# 2026-12-07 — VRT captures at the default four pages

- **Status:** Accepted
- **Date:** 2026-12-07
- **Type:** infra
- **Supersedes:** the `storybookConcurrency: 1` paragraph of [VRT shoots every Storybook story in both schemes](2026-09-25-vrt-shoots-every-storybook-story-in-both-schemes.md). The rest of that record stands.
- **Superseded by:** —
- **Source:** Charcuterie PR #477 (the capture opens a fresh page every 25 shots), released on `workflows-v1` at `1cc8fe7`; this repo's PR #345.

## Decision

The `vrt` job sets no `storybookConcurrency`, so the shared capture runs its default of four pages. The shared capture now closes each page and opens a fresh one every 25 shots, and that keeps four pages well inside the runner's 8 GiB.

## Context

The 2026-09-25 record set one page because four long-lived Chromium renderers grew to 3-4 GB each and the kernel killed Chromium in the 8 GiB runner. That record named the real fix: the shared capture should open a fresh page every N shots. Charcuterie PR #477 does that, with a default of 25 shots per page.

## What we rejected — DO NOT revert to this

- **Going back to `storybookConcurrency: 1` as a memory guard.** Four pages with page replacement peak at 2.68 GiB of the runner's 8 GiB, and one page took about 15-16 minutes against about 10 now.
- **Turning page replacement off for this repo (`storybookShotsPerPage: "0"`).** At four pages, keeping each worker's page for the whole run roughly doubled the runner peak (5.21 GiB against 2.62-2.68 GiB) for no speed gain.

## Why

The old setting cost 6-7 minutes on every pull request and every push to `master`, to stay clear of a memory problem that the shared capture now solves.

## Evidence

All runs: the 922-shot capture (461 stories x 2 schemes) at four pages, Playwright 1.63.0. Runner peaks are the runner container's cgroup `memory.current`, sampled about every 2.7 s during the capture step. The runner has 8 GiB, 2 CPUs, and a 2 GiB `/dev/shm`.

| Run | Charcuterie revision | Fresh page every | Peak memory | Capture step | Result |
| --- | --- | --- | --- | --- | --- |
| Runner, run 47956534823 | `1cc8fe7` (released `workflows-v1`) | 25 shots (default) | 2.68 GiB | 9m45s | 922/922, 0 changed |
| Runner, run 47951773954 | `bd0774e` (pre-release) | 25 shots | 2.62 GiB | 9m10s | 922/922, 0 changed |
| Runner, run 47945701442 | `a697de9` (pre-release) | 50 shots | 3.48 GiB | 9m28s | 922/922, 0 changed |
| Runner, run 47947761197 | `a697de9` (pre-release) | never (each of the four workers kept one page all run) | 5.21 GiB | 9m10s | 922/922, 0 changed |

Each row's settings are the ones its run logged. Between the pre-release revisions and the release, the page pool's failure handling changed (bounded page opens and closes, stopping cleanly), the default moved from 50 to 25 shots per page, and the shared workflows' actions were pinned to commit SHAs.

Local runs at four pages on Charcuterie `a697de9`/`10bf080` (2 CPUs; peak resident memory summed over the capture's process tree, a different metric from the runner's cgroup peak): never 5.83 GB, every 50 shots 4.09 GB, every 25 shots 2.91 GB, in 569 s, 547 s, and 569 s.

The September OOM (11.6 GB locally at four pages, same process-tree metric) did not reproduce on this Chromium even with no page replacement, but that runner run left 2.8 GiB of headroom, and the released default leaves 5.3 GiB.

The `LookupModal` stories race their initial focus between the close button and the search input. One or two of those shots per full local run caught the close button, with or without page replacement. That is 0.125% of the image, under the 2% threshold. Making that story's initial focus deterministic is a separate follow-up.

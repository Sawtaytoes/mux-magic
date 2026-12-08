# 2026-12-07 — VRT captures at the default four pages

- **Status:** Accepted
- **Date:** 2026-12-07
- **Type:** infra
- **Supersedes:** the `storybookConcurrency: 1` paragraph of [VRT shoots every Storybook story in both schemes](2026-09-25-vrt-shoots-every-storybook-story-in-both-schemes.md). The rest of that record stands.
- **Superseded by:** —
- **Source:** Docket task `task_x5mphoj9mui2cvrd`; Charcuterie PR #477 (the capture opens a fresh page every 25 shots); this repo's PR #345.

## Decision

The `vrt` job sets no `storybookConcurrency`, so the shared capture runs its default of four pages. The shared capture now closes each page and opens a fresh one every 25 shots, and that keeps four pages well inside the runner's 8 GiB.

## Context

The 2026-09-25 record set one page because four long-lived Chromium renderers grew to 3-4 GB each and the kernel killed Chromium in the 8 GiB runner. That record named the real fix: the shared capture should open a fresh page every N shots. Charcuterie PR #477 does that, with a default of 25 shots per page.

## What we rejected — DO NOT revert to this

- **Going back to `storybookConcurrency: 1` as a memory guard.** With page replacement, four pages use less memory than one page used before. One page also took about 15-16 minutes, against about 9 now.
- **Turning page replacement off for this repo (`storybookShotsPerPage: "0"`).** It roughly doubles the peak (5.21 GiB against 2.62 GiB on the runner) for no speed gain.

## Why

The old setting cost 6-7 minutes on every pull request and every push to `master`, to stay clear of a memory problem that the shared capture now solves.

## Evidence

All runs: the 922-shot capture (461 stories x 2 schemes) at four pages, Playwright 1.63.0. Runner peaks are the runner container's cgroup `memory.current`, sampled about every 2.7 s during the capture step. The runner has 8 GiB, 2 CPUs, and a 2 GiB `/dev/shm`.

| Run | Fresh page every | Peak memory | Capture step | Result |
| --- | --- | --- | --- | --- |
| Runner, run 47945701442 | 50 shots | 3.48 GiB | 9m28s | 922/922, 0 changed |
| Runner, run 47947761197 | never | 5.21 GiB | 9m10s | 922/922, 0 changed |
| Runner, run 47951773954 | 25 shots (default) | 2.62 GiB | 9m10s | 922/922, 0 changed |

Local runs (2 CPUs; peak resident memory summed over the capture's process tree): never 5.83 GB, every 50 shots 4.09 GB, every 25 shots 2.91 GB, in 569 s, 547 s, and 569 s.

The September OOM (11.6 GB locally at four pages) did not reproduce on this Chromium even with one page all run, but that run left 2.8 GiB of headroom, and the default leaves 5.4 GiB.

The `LookupModal` stories race their initial focus between the close button and the search input. One or two of those shots per full local run caught the close button, with or without page replacement. That is 0.125% of the image, under the 2% threshold. It is tracked in Docket as `task_samcif79mxdxtt71`.

# AGENTS.md

## Prefer MCP, APIs, and CLIs over computer use

For service access and routine reads or writes, prefer an available MCP tool, a
supported HTTP API, or the service's CLI over browser or desktop interaction.
Check the project's runbooks, existing tools, and documented endpoints first.
The presence of browser tools is not a reason to choose computer use. A missing
MCP tool or browser login does not prove that an API or CLI is unavailable.

Use computer interaction when the task needs a visual check, a browser test, a
UI-only operation, or authentication that the available programmatic routes
cannot perform. Keep that interaction narrow, then return to MCP/API/CLI calls
for the rest. If no documented route exists, check the app's existing HTTP
requests before assuming repeated clicks are necessary; do not bypass access
controls. State the specific limitation when computer use is required.

This preference does not grant new access, widen credentials or permissions,
replace a more specific service route, or remove required visual verification.

Guidelines for AI agents working on this codebase. **This file is an index.** The reference docs under [docs/agents/](docs/agents/) are the source of truth — open the one matching your task.

## ⛔ Locked Decisions — read before changing behavior

[docs/decisions/](docs/decisions/) is an **append-only log of settled decisions**. Many were explicit user corrections ("no, that's wrong — do it this way"). **Do not silently reverse, re-litigate, or "improve" a locked decision back into the thing it replaced.** Before redesigning a feature, removing something that looks unused, or "simplifying" an API shape, check the decision log. If you genuinely believe a locked decision should change, do not just change it — propose a new ADR that supersedes the old one and get the user's sign-off first. Skim the [decisions index](docs/decisions/README.md) at the start of any non-trivial task.

## Project

A Node.js CLI and REST API for batch media file operations (MKV track manipulation, file renaming, subtitle merging, etc.) using mkvtoolnix, ffmpeg, and mediainfo.

## Reference Docs (open the one for your task)

| Topic | Doc |
|-------|-----|
| **Locked decisions — settled choices that must not be silently reverted** | [docs/decisions/](docs/decisions/README.md) |
| Runbook — combine two releases (video from A, subs from B); flatten + filename-pairing recipe | [docs/combining-two-releases.md](docs/combining-two-releases.md) |
| **Music tagging — the Picard/MP3Tag replacement: naming rules, defaults, phases** | [docs/picard-parity.md](docs/picard-parity.md), [docs/music-tagging-plan.md](docs/music-tagging-plan.md) |
| Code rules, naming, function style, no-barrels, indentation | [docs/agents/code-rules.md](docs/agents/code-rules.md) |
| **Pickers — every picker is a `Listbox`/`Picker`, never a native `Select`** | [docs/agents/code-rules.md#pickers--always-a-listbox-never-a-native-select](docs/agents/code-rules.md#pickers--always-a-listbox-never-a-native-select) |
| Testing — frameworks, pre-merge gate, forbidden styles, coverage discipline. **Every browser test runs in four windows** (narrow, tall, wide, ultrawide) | [docs/agents/testing.md](docs/agents/testing.md) |
| Test interaction conventions — `user-event`, controlled inputs, `.toBeVisible()` | [docs/agents/test-interactions.md](docs/agents/test-interactions.md) |
| Storybook — required files for new components | [docs/agents/storybook.md](docs/agents/storybook.md) |
| Architecture — Observable-first, API structure, command modules | [docs/agents/architecture.md](docs/agents/architecture.md) |
| Variables system — `runtimeValueType`, two-sources-of-truth contract for numeric variable types | [docs/agents/variables-system.md](docs/agents/variables-system.md) |
| **The provider cache — network-first reads, the AniDB window, the per-job circuit, and the Charcuterie option** | [docs/agents/outbound-http-cache.md](docs/agents/outbound-http-cache.md) |
| External tool binaries (Windows paths for mkvtoolnix / MediaInfo) | [docs/agents/external-tools.md](docs/agents/external-tools.md) |
| **Disc backups — `analyseDiscBackup` / `extractDiscTitles`, what is built, and the traps.** ⚠️ **A DVD is not a Blu-ray here**: an `.iso` cannot be analysed at all (the sidecar is written *inside* `sourcePath`), a DVD title has no segment map so every clustering rule abstains, and a DVD gallery is a menu, not a title | [docs/HANDOFF-disc-backup-title-selection.md](docs/HANDOFF-disc-backup-title-selection.md) |
| Workflows, roles, commit conventions | [docs/agents/workflows.md](docs/agents/workflows.md) |
| Worker port/PID protocol (parallel e2e without collisions) | [docs/agents/worker-port-protocol.md](docs/agents/worker-port-protocol.md) |
| npm publishing — **bump `packages/tools` version in your PR to release `@mux-magic/tools`** | [docs/agents/npm-publishing.md](docs/agents/npm-publishing.md) |
| PowerShell UTF-8 traps (Windows) | [docs/agents/powershell-windows.md](docs/agents/powershell-windows.md) |

## The Five Most-Violated Rules

Full details in [code-rules.md](docs/agents/code-rules.md) — these are the ones agents break most:

1. **No `for` / `for...of` / `while` loops over arrays.** Use `forEach` / `map` / `filter` / `reduce`.
2. **`const` only. No `var`. No `let` mutation.**
3. **Spell every variable name out.** No single letters or abbreviations.
4. **Booleans start with `is` or `has`.** `isSourceDeleted`, not `deleteSource`.
5. **No array mutation.** No `.push`, `.splice`, `.pop`, `.shift`, `.unshift`, in-place `.sort` / `.reverse`. Prefer `xs.concat(item)` over `[...xs, item]`.

Plus: function destructuring (2+ args → single object param), always-braced `if` / `else`, arrow functions with implicit returns, no barrel files, `Array.from(foo.values())` instead of `[...foo.values()]`.

## Before Every Commit

- `pnpm lint` — auto-fix formatting (biome + eslint); re-stage changed files. A lint
  warning fails it, and CI (`pnpm lint:biome`, `pnpm lint:eslint`), the same as an error
- `pnpm typecheck` — full monorepo type check
- `pnpm test` — unit + integration

Before merging UI or API route changes, also run `pnpm e2e`. Full pre-merge gate in [testing.md](docs/agents/testing.md).

## Roles (one-liner)

- **Primary** (repo root, branch `master`): never push unless told; commit as you go.
- **Worker** (`.claude/worktrees/<id>_<slug>/`, branch `worker-<id>-<slug>`): commit and push every change; open a PR against `master`; **merge it yourself after independent review is complete and required CI checks pass** (below).

`master` is the only base branch ([decision](docs/decisions/2026-08-03-master-is-the-only-base-branch.md)). Older worker specs under [docs/workers/](docs/workers/) still say "PR against `feat/mux-magic-revamp`"; that branch no longer exists, so open the PR against `master`.

**Merge your own PR after independent review is complete and required CI checks pass — don't ask.** Squash, via `gh api -X PUT repos/Sawtaytoes/mux-magic/pulls/<n>/merge -f merge_method=squash` (`gh pr merge` trips the shared-worktree lock). The ruleset below prevents merging failed required checks. Completed independent review and passing required checks together permit the merge ([decision](docs/decisions/2026-08-13-agents-merge-their-own-prs-when-ci-is-green.md)). Leaving a green PR open to be asked about is the failure mode this replaced — it stalls the work and makes the owner the queue.

**Merging someone else's PR** is still his call, not yours.

**Redeploy the TrueNAS app yourself after your merge — but only when no job is live.** A master merge builds and pushes the image; it does not redeploy. The app runs the tag `ghcr.io/sawtaytoes/mux-magic:master`, not `latest`. **Check first that the build ran:** when CI fails on master, the `Docker Deploy` run skips its `build` job and still ends as `success`, so read the conclusion of the `build` job (`gh run view <id> --json jobs`). A restart ends every job in flight, so read `GET <deployed-host>/api/jobs/status-counts` first and redeploy only if `running`, `pending` and `paused` are all `0`. Fail closed: a failed request is a "no". Then `midclt call -j app.pull_images mux-magic` and `midclt call -j app.redeploy mux-magic`, and verify a marker from the new build (the hashed asset name in the running container, or for a server change a new name in `/app/packages/server/dist/index.js`), not a 200 ([decision](docs/decisions/2026-09-29-the-agent-redeploys-after-confirming-no-job-is-live.md)).

**Merging to `master` is hard-gated on green CI** by a GitHub ruleset — squash-only PRs, linear history, all CI jobs (`lint`, `typecheck`, `unit-tests`, `e2e`, `storybook-build`, `build-budget`) required, and **no bypass** (the owner token cannot merge past red CI either). Don't try to route around a blocked merge — a red gate means CI failed; fix it ([decision](docs/decisions/2026-08-05-master-merges-are-gated-on-ci-by-a-github-ruleset.md)).

Full worktree / commit conventions in [workflows.md](docs/agents/workflows.md).

## Package Manager

Use pinned pnpm 12.9.1. Bootstrap its native binary with `npm install --global --force --allow-scripts=pnpm pnpm@12.9.1`; use pnpm for dependency commands. One-off executables use `pnpm dlx <pkg>`.

## Git — this checkout may be shallow

Some checkouts of this repo are **shallow clones** (check `test -f .git/shallow`). When shallow, history is truncated and grafted, so `git merge-base`, `git log`, `git rev-list --count`, and ancestry checks **lie**: unrelated-looking roots appear, branches seem to have "no common ancestor," and a plain fast-forward can look like a destructive 1000-commit rewind. It is an artifact, not reality. **Before reasoning about branch relationships, deleting/overwriting, or force-related operations, run `git fetch --unshallow` first** (or `--depth` deeper), then re-check. Trust `git ls-remote origin <ref>` for the true remote head over a possibly-stale local `origin/*` tracking ref.

## Independent adversarial review

Before integrating any change in this repository, including an authorized direct push
to the default branch, obtain review from at least one other agent that did not author
the changes. This includes code, tests, dependencies,
configuration, CI, and documentation; scale review depth to the risk. For risky designs,
seek an early challenge as well as review of the final diff. Give the reviewer the
requirements, applicable instructions, base/head SHAs, full diff, and test evidence.
Ask it to find correctness defects, regressions, edge cases, security problems, and
missing verification; a no-findings result is valid. The reviewer labels each finding
confirmed (what breaks, for whom, and how often, with evidence) or possible (no such
evidence, or a setup no real user has). Reviewers inspect and report; they do not
edit, merge, or deploy.

Fix confirmed defects and re-run affected checks. List possible findings on the PR
with a one-line response instead of fixing them in it. Unresolved confirmed defects
block integration. Re-review substantive changes after fixes
or rebases so the final head is covered; a re-review reads only the changes since the
last reviewed revision and the code they touch, not the whole change again. Record reviewer identity, reviewed SHAs,
findings (or none), resolutions, and verification on the PR; for a direct-push workflow,
use a tracked review note instead. Self-review and passing
CI do not replace independent review. If the reviewer is unavailable, retry or use
another authorized agent; report the gate instead of silently waiving it. Only an
explicit owner instruction can waive the review, with its scope recorded in the same
review evidence.
Existing required checks, merge rules, and deployment verification still apply.

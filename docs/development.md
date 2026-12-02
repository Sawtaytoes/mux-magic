# Local development

## Prerequisites

- **Node.js** 26 (the version in `.nvmrc`)
- **pnpm** 12.9.1, the version pinned in `package.json`
- **Python 3** (for some legacy helpers)
- External binaries on `PATH`: `mkvtoolnix`, `ffmpeg`, `mediainfo`

## Installation

```sh
npm install --global --force --allow-scripts=pnpm pnpm@12.9.1
pnpm install
```

Copy `.env.example` to `.env` and set any environment variables you need (e.g. `PORT`, `TMDB_API_KEY`). See the [setup guide](setup.md#configuration) for the main options and `.env.example` for the complete list.

---

## Start the server

```sh
pnpm dev                   # single front-door on port 3000 (SPA + /api + /storybook)
PORT=8080 pnpm dev         # custom port
```

The dev script (`pnpm --filter @mux-magic/server dev`) spawns one process: Hono root that proxies `/api/*` in-process to the api sub-app, runs Vite in middleware mode at `/` for the SPA (HMR over the same port), and spawns a Storybook child that's reverse-proxied at `/storybook/*`.

---

## Common commands

```sh
pnpm test          # run all tests (vitest)
pnpm typecheck     # TypeScript type check without emitting
pnpm cli-app:build # bundle CLI to build/mux-magic.cjs
```

Tests live next to their source files (`foo.ts` → `foo.test.ts`). The filesystem is globally mocked with `memfs` in tests — see `vitest.setup.ts`.

---

## Regenerating screenshots

Start the server (`pnpm dev`) then run `pnpm generate:screenshots`. This launches headless Chromium with `?mock=1` (MSW fake-data mode — no real files needed) and writes PNGs to `docs/images/`. Playwright Chromium must be installed first:

```sh
pnpm install-playwright-browser
```

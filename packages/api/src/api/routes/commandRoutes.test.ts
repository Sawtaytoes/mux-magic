import {
  getJob,
  resetStore,
} from "@mux-magic/core/src/api/jobStore.js"
import {
  installLogCapture,
  uninstallLogCapture,
} from "@mux-magic/core/src/api/logCapture.js"
import { applyEmbeddedSubtitleDefaults } from "@mux-magic/core/src/app-commands/applyEmbeddedSubtitleDefaults.js"
import { writeAudioTags } from "@mux-magic/core/src/app-commands/writeAudioTags.js"
import { vol } from "memfs"
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { commandRoutes } from "./commandRoutes.js"

vi.mock(
  "@mux-magic/core/src/app-commands/applyEmbeddedSubtitleDefaults.js",
  async () => {
    const { of } = await import("rxjs")
    return {
      applyEmbeddedSubtitleDefaults: vi.fn(() => of([])),
      applyEmbeddedSubtitleDefaultsDefaultProps: {
        outputFolderName: "SUBTITLE-DEFAULTS",
      },
    }
  },
)

vi.mock(
  "@mux-magic/core/src/app-commands/writeAudioTags.js",
  async () => {
    const { of } = await import("rxjs")
    return { writeAudioTags: vi.fn(() => of([])) }
  },
)

// ─── L3 server-side guard for /commands/:name dry-run safety ────────────────
//
// runOrStopStepAtom (single-step Run button) now posts to
// /commands/:name instead of /sequences/run (B4 fix). The dry-run
// query forwarding from P0 (`?fake=success` / `?fake=failure`)
// must also disable real command execution at THIS endpoint, not
// only at /sequences/run.
//
// If any future change makes /commands/:name skip isFakeRequest,
// the deleteFolder-stays-intact assertions below fail — i.e. the
// test is the canonical "real files are protected" contract.

const post = (path: string, body: unknown) =>
  commandRoutes.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const flushAfter = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

const waitFor = async <T>(
  get: () => T | undefined,
  timeoutMs = 3000,
): Promise<T> => {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const value = get()
    if (value !== undefined && value !== null) return value
    await new Promise<void>((resolve) =>
      setImmediate(resolve),
    )
  }
  throw new Error(
    `waitFor: predicate did not resolve within ${timeoutMs}ms`,
  )
}

beforeAll(() => {
  installLogCapture()
})

afterAll(() => {
  uninstallLogCapture()
})

afterEach(() => {
  resetStore()
  vi.mocked(writeAudioTags).mockClear()
  vi.mocked(applyEmbeddedSubtitleDefaults).mockClear()
})

describe("POST /commands/:name — dry-run safety", () => {
  test("embedded subtitle defaults advertises its separate output and forwards recursion", async () => {
    const response = await post(
      "/commands/applyEmbeddedSubtitleDefaults",
      {
        sourcePath: "/staged",
        isRecursive: true,
        recursiveDepth: 2,
      },
    )
    expect(response.status).toBe(202)
    const body = (await response.json()) as {
      jobId: string
      outputFolderName: string
    }
    expect(body.outputFolderName).toBe("SUBTITLE-DEFAULTS")
    await waitFor(() =>
      getJob(body.jobId)?.status === "completed"
        ? true
        : undefined,
    )
    expect(
      applyEmbeddedSubtitleDefaults,
    ).toHaveBeenCalledWith({
      sourcePath: "/staged",
      isRecursive: true,
      recursiveDepth: 2,
    })
  })
  test("embedded subtitle defaults rejects an invalid recursive depth", async () => {
    const response = await post(
      "/commands/applyEmbeddedSubtitleDefaults",
      { sourcePath: "/staged", recursiveDepth: -1 },
    )
    expect(response.status).toBe(400)
    expect(
      applyEmbeddedSubtitleDefaults,
    ).not.toHaveBeenCalled()
  })
  test("writeAudioTags forwards a disc number bulk edit", async () => {
    const response = await post(
      "/commands/writeAudioTags",
      {
        discNumber: 4,
        sourcePath: "/music/album/disc-4",
        totalDiscs: 5,
      },
    )
    expect(response.status).toBe(202)

    const { jobId } = (await response.json()) as {
      jobId: string
    }
    await waitFor(() => {
      const status = getJob(jobId)?.status
      return status === "completed" || status === "failed"
        ? status
        : undefined
    })

    expect(writeAudioTags).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePath: "/music/album/disc-4",
        tags: {
          discNumber: 4,
          totalDiscs: 5,
        },
      }),
    )
  })

  test("deleteFolder via ?fake=success leaves the target folder intact", async () => {
    vol.fromJSON({
      "/precious-cmd/keep-me.txt": "irreplaceable",
      "/precious-cmd/nested/also-keep-me.bin":
        "also-irreplaceable",
    })

    const response = await post(
      "/commands/deleteFolder?fake=success",
      {
        sourcePath: "/precious-cmd",
        confirm: true,
      },
    )
    expect(response.status).toBe(202)
    const { jobId } = (await response.json()) as {
      jobId: string
    }

    await waitFor(() => {
      const status = getJob(jobId)?.status
      return status === "completed" || status === "failed"
        ? status
        : undefined
    })

    expect(getJob(jobId)?.status).toBe("completed")
    // The folder MUST still exist. Failure here = dry-run is broken.
    expect(vol.existsSync("/precious-cmd")).toBe(true)
    expect(
      vol.existsSync("/precious-cmd/keep-me.txt"),
    ).toBe(true)
    expect(
      vol.existsSync(
        "/precious-cmd/nested/also-keep-me.bin",
      ),
    ).toBe(true)
  })

  test("deleteFolder via ?fake=failure leaves the target folder intact (job fails as scripted)", async () => {
    vol.fromJSON({
      "/precious-cmd-failure/keep-me.txt":
        "irreplaceable-failure",
    })

    const response = await post(
      "/commands/deleteFolder?fake=failure",
      {
        sourcePath: "/precious-cmd-failure",
        confirm: true,
      },
    )
    expect(response.status).toBe(202)
    const { jobId } = (await response.json()) as {
      jobId: string
    }

    await waitFor(() => {
      const status = getJob(jobId)?.status
      return status === "completed" || status === "failed"
        ? status
        : undefined
    })

    expect(getJob(jobId)?.status).toBe("failed")
    // The folder MUST still exist even in failure mode — the fake
    // observable never calls rm.
    expect(vol.existsSync("/precious-cmd-failure")).toBe(
      true,
    )
    expect(
      vol.existsSync("/precious-cmd-failure/keep-me.txt"),
    ).toBe(true)
  })

  // CONTROL: prove the test fixture would otherwise delete — i.e.
  // a dry-run regression would actually be caught.
  test("CONTROL: deleteFolder WITHOUT ?fake actually deletes the folder", async () => {
    vol.fromJSON({
      "/control-cmd-doomed/keep-me.txt": "this will go",
    })

    const response = await post("/commands/deleteFolder", {
      sourcePath: "/control-cmd-doomed",
      confirm: true,
    })
    expect(response.status).toBe(202)
    const { jobId } = (await response.json()) as {
      jobId: string
    }
    await flushAfter(40)

    expect(getJob(jobId)?.status).toBe("completed")
    expect(vol.existsSync("/control-cmd-doomed")).toBe(
      false,
    )
  })

  // ─── extractSubtitles accepts the builder's { code } language shape ──────
  //
  // The web LanguageCodesField always emits subtitlesLanguages as
  // [{ code: "eng" }] objects. The schema used to accept only bare enum
  // strings, so every such request 400'd at validation with an opaque
  // ZodError before the handler ran. These two tests pin the fix at the
  // full route boundary: the object shape is now accepted (202), and the
  // handler maps it down to the bare code the core command consumes.
  test("extractSubtitles accepts subtitlesLanguages: [{ code }] object shape (202, not 400)", async () => {
    vol.fromJSON({
      "/subs-src/keep.mkv": "video",
    })

    const response = await post(
      "/commands/extractSubtitles?fake=success",
      {
        sourcePath: "/subs-src",
        subtitlesLanguages: [{ code: "eng" }],
        typesMode: "include",
        subtitleTypes: ["ass"],
      },
    )

    expect(response.status).toBe(202)
    const { jobId } = (await response.json()) as {
      jobId: string
    }
    const status = await waitFor(
      () => getJob(jobId)?.status,
    )
    expect(["running", "completed"]).toContain(status)
  })

  test("extractSubtitles still accepts bare code strings", async () => {
    vol.fromJSON({
      "/subs-src-2/keep.mkv": "video",
    })

    const response = await post(
      "/commands/extractSubtitles?fake=success",
      {
        sourcePath: "/subs-src-2",
        subtitlesLanguages: ["eng"],
      },
    )

    expect(response.status).toBe(202)
  })
})

describe("POST /commands/:name — allowed file roots", () => {
  const originalRoots = process.env.ALLOWED_FILE_ROOTS

  afterEach(() => {
    if (originalRoots === undefined) {
      delete process.env.ALLOWED_FILE_ROOTS
    } else {
      process.env.ALLOWED_FILE_ROOTS = originalRoots
    }
  })

  test("refuses deleteFolder outside the roots before a job starts", async () => {
    process.env.ALLOWED_FILE_ROOTS = "/media"
    vol.fromJSON({ "/outside/keep.mkv": "keep" })

    const response = await post("/commands/deleteFolder", {
      sourcePath: "/outside",
      confirm: true,
    })
    await flushAfter(40)

    expect(response.status).toBe(400)
    expect(await response.text()).toMatch(
      /outside the allowed file roots/,
    )
    expect(vol.existsSync("/outside/keep.mkv")).toBe(true)
  })

  test("refuses a moveFiles destination outside the roots", async () => {
    process.env.ALLOWED_FILE_ROOTS = "/media"
    vol.fromJSON({ "/media/Anime/ep01.mkv": "episode" })

    const response = await post("/commands/moveFiles", {
      sourcePath: "/media/Anime",
      destinationPath: "/outside",
    })
    await flushAfter(40)

    expect(response.status).toBe(400)
    expect(vol.existsSync("/media/Anime/ep01.mkv")).toBe(
      true,
    )
  })
})

test("bulk tag jobs forward the removal controls and every artist ID", async () => {
  const response = await post("/commands/writeAudioTags", {
    sourcePath: "/music",
    isDryRun: true,
    fieldsToRemove: ["BARCODE"],
    isEmbeddedPicturesCleared: true,
    musicBrainzArtistId: ["one", "two"],
    musicBrainzAlbumArtistId: ["one", "two"],
  })
  expect(response.status).toBe(202)
  expect(
    vi.mocked(writeAudioTags),
  ).toHaveBeenLastCalledWith({
    sourcePath: "/music",
    isDryRun: true,
    isRecursive: false,
    recursiveDepth: 1,
    isTimestampPreserved: true,
    isAllTagsCleared: false,
    isEmbeddedPicturesCleared: true,
    fieldsToRemove: ["BARCODE"],
    tags: {
      musicBrainzArtistId: ["one", "two"],
      musicBrainzAlbumArtistId: ["one", "two"],
    },
  })
})

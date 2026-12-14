import * as fileSystemSync from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { getFilesAtDepth } from "@mux-magic/tools"
import { vol } from "memfs"
import {
  concatMap,
  firstValueFrom,
  lastValueFrom,
  toArray,
} from "rxjs"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"

import {
  aclSafeCopyFile,
  aclSafeCopyFolder,
  assertWritablePaths,
  makeDirectory,
  mkdir,
  open,
  rename,
  renameFileOrFolder,
  renameListedFile,
  rm,
  unlink,
  writeFile,
} from "./guardedFileWrites.js"
import { PathSafetyError } from "./pathSafety.js"

vi.mock("./currentEnvironment.js", () => ({
  getCwd: () => "/media/show",
  getPlatform: () => "linux",
}))

const originalAllowedFileRoots =
  process.env.ALLOWED_FILE_ROOTS
const originalIsContainerized = process.env.IS_CONTAINERIZED

const restoreEnvironmentVariable = (
  name: string,
  value: string | undefined,
) => {
  if (value === undefined) {
    delete process.env[name]
  } else {
    process.env[name] = value
  }
}

beforeEach(() => {
  delete process.env.ALLOWED_FILE_ROOTS
  delete process.env.IS_CONTAINERIZED
  vol.fromJSON({
    "/media/show/episode.mkv": "episode",
    "/outside/secret.txt": "secret",
    "/outside/folder/kept.srt": "kept",
  })
  vol.symlinkSync(
    "/outside/secret.txt",
    "/media/show/link.txt",
  )
  vol.symlinkSync(
    "/outside/folder",
    "/media/show/linked-folder",
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  restoreEnvironmentVariable(
    "ALLOWED_FILE_ROOTS",
    originalAllowedFileRoots,
  )
  restoreEnvironmentVariable(
    "IS_CONTAINERIZED",
    originalIsContainerized,
  )
})

describe("with no allowed roots (a source install or the desktop CLI)", () => {
  test("writes anywhere, as before", async () => {
    await writeFile("/outside/new.txt", "new")

    await expect(
      readFile("/outside/new.txt", "utf8"),
    ).resolves.toBe("new")
  })

  test("accepts a relative path", () => {
    expect(() => {
      assertWritablePaths({
        isLinkFollowed: true,
        paths: ["../../anywhere/notes.txt"],
      })
    }).not.toThrow()
  })
})

describe("with ALLOWED_FILE_ROOTS set", () => {
  beforeEach(() => {
    process.env.ALLOWED_FILE_ROOTS = "/media"
  })

  test("writes a file inside the root", async () => {
    await writeFile("/media/show/episode.ass", "subtitles")

    await expect(
      readFile("/media/show/episode.ass", "utf8"),
    ).resolves.toBe("subtitles")
  })

  test("refuses a write outside the root and leaves the disk unchanged", async () => {
    await expect(
      writeFile("/outside/new.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(stat("/outside/new.txt")).rejects.toThrow()
  })

  // The working directory is mocked as /media/show.
  test("accepts a relative path that resolves inside the root", () => {
    expect(() => {
      assertWritablePaths({
        isLinkFollowed: true,
        paths: ["episode.ass"],
      })
    }).not.toThrow()
  })

  test("refuses a relative path that resolves outside the root", async () => {
    await expect(
      writeFile("../../outside/new.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(stat("/outside/new.txt")).rejects.toThrow()
  })

  test("refuses a write through a file link that points outside the root", async () => {
    await expect(
      writeFile("/media/show/link.txt", "overwritten"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      readFile("/outside/secret.txt", "utf8"),
    ).resolves.toBe("secret")
  })

  test("still deletes the link itself, because only the link inside the root changes", async () => {
    await unlink("/media/show/link.txt")

    await expect(
      readFile("/outside/secret.txt", "utf8"),
    ).resolves.toBe("secret")
  })

  test("refuses a delete reached by descending through a folder link that points outside the root", async () => {
    await expect(
      unlink("/media/show/linked-folder/kept.srt"),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      rm("/media/show/linked-folder/kept.srt", {
        force: true,
      }),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      readFile("/outside/folder/kept.srt", "utf8"),
    ).resolves.toBe("kept")
  })

  test("refuses a folder created through a folder link that points outside the root", async () => {
    await expect(
      mkdir("/media/show/linked-folder/NEW", {
        recursive: true,
      }),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      firstValueFrom(makeDirectory("/outside/NEW")),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      stat("/outside/folder/NEW"),
    ).rejects.toThrow()
    await expect(stat("/outside/NEW")).rejects.toThrow()
  })

  test("refuses a rename that moves a file out of the root and keeps the source", async () => {
    await expect(
      rename(
        "/media/show/episode.mkv",
        "/outside/episode.mkv",
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      firstValueFrom(
        renameFileOrFolder({
          newPath: "/outside/episode.mkv",
          oldPath: "/media/show/episode.mkv",
        }),
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      readFile("/media/show/episode.mkv", "utf8"),
    ).resolves.toBe("episode")
    await expect(
      stat("/outside/episode.mkv"),
    ).rejects.toThrow()
  })

  test("refuses a rename that moves a file from outside into the root", async () => {
    await expect(
      rename(
        "/outside/secret.txt",
        "/media/show/secret.txt",
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      readFile("/outside/secret.txt", "utf8"),
    ).resolves.toBe("secret")
  })

  test("renames inside the root", async () => {
    await rename(
      "/media/show/episode.mkv",
      "/media/show/Episode 01.mkv",
    )

    await expect(
      readFile("/media/show/Episode 01.mkv", "utf8"),
    ).resolves.toBe("episode")
  })
})

describe("with ALLOWED_FILE_ROOTS set, paths a helper computes", () => {
  beforeEach(() => {
    process.env.ALLOWED_FILE_ROOTS = "/media"
  })

  test("refuses a write through a link whose target does not exist yet", async () => {
    vol.symlinkSync(
      "/outside/not-created-yet.txt",
      "/media/show/dangling.txt",
    )

    await expect(
      writeFile("/media/show/dangling.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      stat("/outside/not-created-yet.txt"),
    ).rejects.toThrow()
  })

  // A recursive mkdir walks the raw segments, so `..` could create a
  // folder outside before the path lands inside a root.
  test("refuses any `..` in the path when roots apply", async () => {
    vol.mkdirSync("/outside/child", { recursive: true })
    vol.symlinkSync("/outside/child", "/media/show/hop")

    await expect(
      writeFile("/media/show/hop/../escaped.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      writeFile("hop/../escaped.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      rename(
        "/media/show/episode.mkv",
        "/media/show/hop/../episode.mkv",
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      mkdir("/outside/new/../../media/show/child", {
        recursive: true,
      }),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      unlink("/media/show/extras/../episode.mkv"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      stat("/outside/escaped.txt"),
    ).rejects.toThrow()
    await expect(stat("/outside/new")).rejects.toThrow()
    await expect(
      readFile("/media/show/episode.mkv", "utf8"),
    ).resolves.toBe("episode")
  })

  // The system takes `hop/..` inside a link target as the parent of
  // where `hop` leads, so a lexical collapse would check the wrong path.
  test("refuses a link whose target climbs out through another link", async () => {
    vol.mkdirSync("/outside/child", { recursive: true })
    vol.symlinkSync("/outside/child", "/media/show/hop")
    vol.symlinkSync("hop/../folder", "/media/show/sneaky")

    await expect(
      writeFile("/media/show/sneaky/escaped.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      stat("/outside/folder/escaped.txt"),
    ).rejects.toThrow()
  })

  test("follows a link whose target uses `..` to stay inside the root", () => {
    vol.mkdirSync("/media/extras", { recursive: true })
    vol.symlinkSync("../extras", "/media/show/extras-link")

    expect(() => {
      assertWritablePaths({
        isLinkFollowed: true,
        paths: ["/media/show/extras-link/episode.ass"],
      })
    }).not.toThrow()
  })

  // On Linux a backslash is part of a file name, not a separator.
  test("refuses a write through a link whose name holds a backslash", async () => {
    vol.symlinkSync("/outside/folder", "/media/show/a\\b")

    await expect(
      writeFile("/media/show/a\\b/escaped.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      unlink("/media/show/a\\b/kept.srt"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      stat("/outside/folder/escaped.txt"),
    ).rejects.toThrow()
    await expect(
      readFile("/outside/folder/kept.srt", "utf8"),
    ).resolves.toBe("kept")
  })

  // A trailing separator makes the system follow the link to its folder.
  test("refuses a delete of a folder link written with a trailing separator", async () => {
    await expect(
      rm("/media/show/linked-folder/", { recursive: true }),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      rm("/media/show/linked-folder/.", {
        recursive: true,
      }),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      readFile("/outside/folder/kept.srt", "utf8"),
    ).resolves.toBe("kept")
  })

  // Each link here expands into two copies of the one before it, so a
  // limit counted per segment would allow exponential work. The limit
  // counts every link followed in the whole path.
  test("stops a path whose links expand into each other", () => {
    vol.symlinkSync(".", "/media/show/link0")
    Array.from(
      { length: 15 },
      (_, index) => index + 1,
    ).forEach((linkNumber) => {
      vol.symlinkSync(
        `link${linkNumber - 1}/link${linkNumber - 1}`,
        `/media/show/link${linkNumber}`,
      )
    })

    expect(() => {
      assertWritablePaths({
        isLinkFollowed: true,
        paths: ["/media/show/link15/episode.ass"],
      })
    }).toThrow(/Too many symbolic links/u)
  })

  // `/media/show/escape` points at a name with an invalid UTF-8 byte,
  // which is itself a link to /outside. Decoding the first target as a
  // string would replace that byte and miss the second link.
  test("refuses a link whose target is not valid UTF-8", () => {
    // memfs stores link targets as strings, so the raw bytes Linux would
    // return are supplied here.
    vol.symlinkSync("/media/show/bad", "/media/show/escape")
    const invalidTargetBytes = Buffer.from([
      ...Buffer.from("/media/show/bad", "utf8"),
      0xff,
    ])
    vi.spyOn(
      fileSystemSync,
      "readlinkSync",
    ).mockImplementation(() => invalidTargetBytes)

    expect(() => {
      assertWritablePaths({
        isLinkFollowed: true,
        paths: ["/media/show/escape/new.txt"],
      })
    }).toThrow(/not valid UTF-8/u)
  })

  test("refuses a Buffer path that is not valid UTF-8", async () => {
    await expect(
      writeFile(
        Buffer.from([
          ...Buffer.from("/media/show/bad", "utf8"),
          0xff,
        ]),
        "new",
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)
  })

  // With a root that does not exist yet, a recursive mkdir would also
  // create the missing folders above the root.
  test("refuses a recursive mkdir that would create folders above a missing root", async () => {
    process.env.ALLOWED_FILE_ROOTS =
      "/missing-parent/allowed"

    await expect(
      mkdir("/missing-parent/allowed/child", {
        recursive: true,
      }),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(stat("/missing-parent")).rejects.toThrow()
  })

  test("refuses a copy whose temporary file is a link that leads outside", async () => {
    vol.fromJSON({ "/media/show/source.txt": "source" })
    vol.symlinkSync(
      "/outside/secret.txt",
      "/media/show/copy.txt.muxmagic.tmp",
    )

    await expect(
      aclSafeCopyFile(
        "/media/show/source.txt",
        "/media/show/copy.txt",
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      readFile("/outside/secret.txt", "utf8"),
    ).resolves.toBe("secret")
  })

  test("refuses a folder copy that reaches a link inside the destination", async () => {
    vol.fromJSON({
      "/media/source/child/file.txt": "file",
      "/media/destination/kept.txt": "kept",
    })
    vol.symlinkSync(
      "/outside/folder",
      "/media/destination/child",
    )

    await expect(
      aclSafeCopyFolder(
        "/media/source",
        "/media/destination",
      ),
    ).rejects.toBeInstanceOf(PathSafetyError)

    await expect(
      stat("/outside/folder/file.txt"),
    ).rejects.toThrow()
  })

  test("still runs a caller's own copy check after the root check", async () => {
    vol.fromJSON({ "/media/show/source.txt": "source" })
    const assertWritablePath = vi.fn()

    await aclSafeCopyFile(
      "/media/show/source.txt",
      "/media/show/copy.txt",
      { assertWritablePath },
    )

    expect(
      assertWritablePath.mock.calls.map(
        ([request]) => request,
      ),
    ).toEqual([
      {
        isLinkFollowed: false,
        path: "/media/show/copy.txt",
      },
      {
        isLinkFollowed: false,
        path: "/media/show/copy.txt.muxmagic.tmp",
      },
      {
        isLinkFollowed: true,
        path: "/media/show/copy.txt.muxmagic.tmp",
      },
    ])
  })

  test("refuses a writable open outside the root and allows a read-only one", async () => {
    await expect(
      open("/outside/secret.txt", "r+"),
    ).rejects.toBeInstanceOf(PathSafetyError)

    const handle = await open("/outside/secret.txt", "r")
    await handle.close()
  })
})

describe("renameListedFile with ALLOWED_FILE_ROOTS set", () => {
  beforeEach(() => {
    process.env.ALLOWED_FILE_ROOTS = "/media"
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.spyOn(console, "info").mockImplementation(() => {})
  })

  // The walk descends through /media/show/linked-folder into
  // /outside/folder, so the rename paths are found while it runs.
  test("skips a file found through a folder link that leaves the root", async () => {
    const renames = await lastValueFrom(
      getFilesAtDepth({
        depth: 2,
        sourcePath: "/media",
      }).pipe(
        concatMap((fileInfo) =>
          renameListedFile({
            fileInfo,
            renamedFilename: "renamed",
          }),
        ),
        toArray(),
      ),
    )

    // link.txt is a file link that sits inside the root, so renaming the
    // link itself is allowed; only kept.srt, reached through the folder
    // link, is outside.
    expect(renames).toEqual([
      {
        newPath: "/media/show/renamed.mkv",
        oldPath: "/media/show/episode.mkv",
      },
      {
        newPath: "/media/show/renamed.txt",
        oldPath: "/media/show/link.txt",
      },
    ])
    await expect(
      readFile("/outside/folder/kept.srt", "utf8"),
    ).resolves.toBe("kept")
    await expect(
      stat("/outside/folder/renamed.srt"),
    ).rejects.toThrow()
  })

  test("skips a new name that leaves the folder for somewhere outside the root", async () => {
    const renames = await lastValueFrom(
      getFilesAtDepth({
        depth: 0,
        sourcePath: "/media/show",
      }).pipe(
        concatMap((fileInfo) =>
          renameListedFile({
            fileInfo,
            renamedFilename: "../../outside/stolen",
          }),
        ),
        toArray(),
      ),
    )

    expect(renames).toEqual([])
    await expect(
      readFile("/media/show/episode.mkv", "utf8"),
    ).resolves.toBe("episode")
  })
})

describe("in a container with no ALLOWED_FILE_ROOTS", () => {
  beforeEach(() => {
    process.env.IS_CONTAINERIZED = "true"
  })

  test("limits writes to /media", async () => {
    await writeFile("/media/show/episode.ass", "subtitles")

    await expect(
      writeFile("/outside/new.txt", "new"),
    ).rejects.toBeInstanceOf(PathSafetyError)
    await expect(
      readFile("/media/show/episode.ass", "utf8"),
    ).resolves.toBe("subtitles")
  })
})

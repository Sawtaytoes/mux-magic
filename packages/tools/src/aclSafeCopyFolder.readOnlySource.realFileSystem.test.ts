import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"

// memfs ignores file modes, and a read-only source is the whole point
// here: libuv's copyFile gives the copy the source's mode, so every file
// the copy writes for a read-only Blu-ray backup is read-only as well.
// These cases run on the real file system, in a temporary folder.
vi.unmock("node:fs")

// The restricted-ACL case swaps copyFile for libuv's behavior on an
// `aclmode=restricted` ZFS dataset; every other case uses the real one.
const copyFileState = {
  isRestrictedAclSimulated: false,
  restrictedAclCopyCount: 0,
}

vi.mock("node:fs/promises", async (importOriginal) => {
  const actualModule =
    await importOriginal<
      typeof import("node:fs/promises")
    >()
  // libuv opens the destination with the source's mode, then calls
  // fchmod before it copies any bytes. Under aclmode=restricted that
  // fchmod fails EPERM, and libuv removes the destination it opened.
  const restrictedAclCopyFile: typeof actualModule.copyFile =
    async (_sourcePath, destinationPath) => {
      copyFileState.restrictedAclCopyCount += 1
      await actualModule.writeFile(destinationPath, "")
      await actualModule.unlink(destinationPath)
      throw Object.assign(
        new Error(
          "EPERM: operation not permitted, copyfile",
        ),
        { code: "EPERM" },
      )
    }
  return {
    ...actualModule,
    copyFile: ((...argumentList) =>
      copyFileState.isRestrictedAclSimulated
        ? restrictedAclCopyFile(...argumentList)
        : actualModule.copyFile(
            ...argumentList,
          )) as typeof actualModule.copyFile,
  }
})

const { aclSafeCopyFolder } = await import(
  "./aclSafeCopyFolder.js"
)
const { aclSafeCopyFile } = await import(
  "./aclSafeCopyFile.js"
)

const TEMP_SUFFIX = ".muxmagic.tmp"
// Real disk writes on a loaded machine took up to 6 s per case here;
// the default 5 s limit would fail a correct copy.
const REAL_DISK_TIMEOUT_MILLISECONDS = 30_000
const READ_ONLY_FILE_MODE = 0o444
const READ_ONLY_FOLDER_MODE = 0o555
const WRITABLE_FOLDER_MODE = 0o755

// The three files the 2026-09-08 Blu-ray copies failed on, plus the
// index beside them.
const blurayFiles: ReadonlyArray<{
  relativePath: string
  content: string
}> = [
  {
    relativePath: "BDMV/index.bdmv",
    content: "INDX0300",
  },
  {
    relativePath: "BDMV/META/DL/bdmt_eng.xml",
    content: "<disclib/>",
  },
  {
    relativePath: "BDMV/BACKUP/PLAYLIST/01001.mpls",
    content: "MPLS0300",
  },
  {
    relativePath: "CERTIFICATE/BACKUP/id.bdmv",
    content: "BDID0200",
  },
]

const blurayFolders = [
  "BDMV/META/DL",
  "BDMV/META",
  "BDMV/BACKUP/PLAYLIST",
  "BDMV/BACKUP",
  "BDMV",
  "CERTIFICATE/BACKUP",
  "CERTIFICATE",
]

const testState = {
  rootPath: "",
}

const getSourcePath = () =>
  join(testState.rootPath, "source")

const getDestinationPath = () =>
  join(testState.rootPath, "destination")

const getFileMode = (path: string) =>
  statSync(path).mode & 0o777

// Builds the tree, then makes every file and folder read-only, deepest
// folder first, the way a disc backup arrives.
const createReadOnlyBluray = () => {
  blurayFiles.forEach(({ relativePath, content }) => {
    const filePath = join(getSourcePath(), relativePath)
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, content)
    chmodSync(filePath, READ_ONLY_FILE_MODE)
  })
  blurayFolders.forEach((relativePath) => {
    chmodSync(
      join(getSourcePath(), relativePath),
      READ_ONLY_FOLDER_MODE,
    )
  })
  chmodSync(getSourcePath(), READ_ONLY_FOLDER_MODE)
}

const expectSourceUnchanged = () => {
  blurayFiles.forEach(({ relativePath, content }) => {
    const filePath = join(getSourcePath(), relativePath)
    expect(readFileSync(filePath, "utf8")).toBe(content)
    expect(getFileMode(filePath)).toBe(READ_ONLY_FILE_MODE)
  })
}

const expectDestinationComplete = () => {
  blurayFiles.forEach(({ relativePath, content }) => {
    const filePath = join(
      getDestinationPath(),
      relativePath,
    )
    expect(readFileSync(filePath, "utf8")).toBe(content)
    expect(() =>
      statSync(filePath.concat(TEMP_SUFFIX)),
    ).toThrow()
  })
}

beforeEach(() => {
  testState.rootPath = mkdtempSync(
    join(tmpdir(), "mux-magic-read-only-bluray-"),
  )
  copyFileState.isRestrictedAclSimulated = false
  copyFileState.restrictedAclCopyCount = 0
  createReadOnlyBluray()
})

afterEach(() => {
  chmodSync(getSourcePath(), WRITABLE_FOLDER_MODE)
  blurayFolders.forEach((relativePath) => {
    chmodSync(
      join(getSourcePath(), relativePath),
      WRITABLE_FOLDER_MODE,
    )
  })
  rmSync(testState.rootPath, { recursive: true })
})

describe("aclSafeCopyFolder with a read-only Blu-ray source", {
  timeout: REAL_DISK_TIMEOUT_MILLISECONDS,
}, () => {
  test("copies every read-only metadata file and leaves the source unchanged", async () => {
    await aclSafeCopyFolder(
      getSourcePath(),
      getDestinationPath(),
    )

    expectDestinationComplete()
    expectSourceUnchanged()
  })

  test("copies the tree again over its own read-only copy when overwriting is allowed", async () => {
    await aclSafeCopyFolder(
      getSourcePath(),
      getDestinationPath(),
    )

    await aclSafeCopyFolder(
      getSourcePath(),
      getDestinationPath(),
      { isOverwriteAllowed: true },
    )

    expectDestinationComplete()
    expectSourceUnchanged()
  })

  test("replaces a read-only temporary file that an interrupted copy left behind", async () => {
    const stalePlaylistPath = join(
      getDestinationPath(),
      "BDMV/BACKUP/PLAYLIST/01001.mpls",
    ).concat(TEMP_SUFFIX)
    mkdirSync(dirname(stalePlaylistPath), {
      recursive: true,
    })
    writeFileSync(stalePlaylistPath, "MPLS")
    chmodSync(stalePlaylistPath, READ_ONLY_FILE_MODE)

    await aclSafeCopyFolder(
      getSourcePath(),
      getDestinationPath(),
    )

    expectDestinationComplete()
    expectSourceUnchanged()
  })

  test("stages every read-only file when a restricted ACL refuses libuv's chmod", async () => {
    copyFileState.isRestrictedAclSimulated = true

    await aclSafeCopyFolder(
      getSourcePath(),
      getDestinationPath(),
    )

    expect(copyFileState.restrictedAclCopyCount).toBe(
      blurayFiles.length,
    )
    expectDestinationComplete()
    expectSourceUnchanged()
  })
})

describe("aclSafeCopyFile never removes a read-only source", {
  timeout: REAL_DISK_TIMEOUT_MILLISECONDS,
}, () => {
  test("refuses a source that is the destination's own temporary path", async () => {
    const sourceFilePath = join(
      testState.rootPath,
      "01001.mpls".concat(TEMP_SUFFIX),
    )
    writeFileSync(sourceFilePath, "MPLS0300")
    chmodSync(sourceFilePath, READ_ONLY_FILE_MODE)

    await expect(
      aclSafeCopyFile(
        sourceFilePath,
        join(testState.rootPath, "01001.mpls"),
      ),
    ).rejects.toMatchObject({ code: "EINVAL" })

    expect(readFileSync(sourceFilePath, "utf8")).toBe(
      "MPLS0300",
    )
    expect(getFileMode(sourceFilePath)).toBe(
      READ_ONLY_FILE_MODE,
    )
  })

  test("refuses a source that reaches the temporary path through a linked folder", async () => {
    const sourceFilePath = join(
      testState.rootPath,
      "01001.mpls".concat(TEMP_SUFFIX),
    )
    writeFileSync(sourceFilePath, "MPLS0300")
    chmodSync(sourceFilePath, READ_ONLY_FILE_MODE)
    const linkedFolderPath = join(
      testState.rootPath,
      "linked",
    )
    symlinkSync(testState.rootPath, linkedFolderPath)

    await expect(
      aclSafeCopyFile(
        sourceFilePath,
        join(linkedFolderPath, "01001.mpls"),
      ),
    ).rejects.toMatchObject({ code: "EINVAL" })

    expect(readFileSync(sourceFilePath, "utf8")).toBe(
      "MPLS0300",
    )
  })

  test("reports the abort, not EEXIST, when the destination exists and the signal is already aborted", async () => {
    const destinationFilePath = join(
      testState.rootPath,
      "index.bdmv",
    )
    writeFileSync(destinationFilePath, "OLD")

    await expect(
      aclSafeCopyFile(
        join(getSourcePath(), "BDMV/index.bdmv"),
        destinationFilePath,
        {
          signal: AbortSignal.abort(new Error("cancelled")),
        },
      ),
    ).rejects.toThrow("cancelled")

    expect(readFileSync(destinationFilePath, "utf8")).toBe(
      "OLD",
    )
  })

  test("changes nothing on disk when the signal is already aborted", async () => {
    const destinationFilePath = join(
      testState.rootPath,
      "id.bdmv",
    )
    const staleTempPath =
      destinationFilePath.concat(TEMP_SUFFIX)
    writeFileSync(staleTempPath, "BDID")
    const onProgress = vi.fn()

    await expect(
      aclSafeCopyFile(
        join(getSourcePath(), "CERTIFICATE/BACKUP/id.bdmv"),
        destinationFilePath,
        {
          onProgress,
          signal: AbortSignal.abort(new Error("cancelled")),
        },
      ),
    ).rejects.toThrow("cancelled")

    expect(readFileSync(staleTempPath, "utf8")).toBe("BDID")
    expect(() => statSync(destinationFilePath)).toThrow()
    expect(onProgress).not.toHaveBeenCalled()
    expectSourceUnchanged()
  })
})

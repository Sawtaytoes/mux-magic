import {
  createReadStream,
  createWriteStream,
  constants as fsConstants,
} from "node:fs"
import { copyFile, stat, unlink } from "node:fs/promises"
import { resolve } from "node:path"
import { Transform } from "node:stream"
import { pipeline } from "node:stream/promises"

import { hasErrorCode } from "./hasErrorCode.js"
import { renameOntoDestination } from "./renameOntoDestination.js"
import { tryLinuxClone } from "./tryLinuxClone.js"

/**
 * Per-chunk progress notification fired while a single file is being
 * copied. `bytesWritten` accumulates monotonically up to `totalBytes`
 * across the lifetime of one file copy. `source`/`destination`
 * identify which file the event belongs to.
 */
export type CopyProgressEvent = {
  source: string
  destination: string
  bytesWritten: number
  totalBytes: number
}

/**
 * Optional behavior toggles for `aclSafeCopyFile`.
 *
 * `onProgress` receives byte-level updates while the streaming tier
 * runs. The kernel block-copy tier is a single syscall from Node's
 * view — no per-chunk callback exists, so a single completion event
 * is emitted instead.
 *
 * `signal` aborts the streaming tier mid-pipeline. The kernel tier
 * cannot be cancelled partway through (one syscall); an aborted
 * signal observed before/after Tier 1 still tears down correctly
 * (the temp is unlinked, no rename happens).
 *
 * `isOverwriteAllowed: true` opts into last-write-wins semantics. The
 * default refuses to clobber: if `destination` already exists the
 * function rejects with an `EEXIST`-shaped error before opening the
 * source. Callers that want mirror-sync / idempotent-re-run behavior
 * must opt in explicitly.
 *
 * `assertWritablePath` lets a caller refuse a path before the copy
 * changes it. It is called with every path the copy creates, writes, or
 * replaces, including ones the copy computes itself: the temporary file
 * beside each destination and every file, folder, and link inside a
 * copied folder. `isLinkFollowed` is true when the write goes through a
 * symbolic link at that path (writing file content) and false when it
 * changes the directory entry itself (creating a folder or link, or the
 * final rename). It throws to refuse; the copy then rejects with that
 * error before it touches the path.
 */
export type CopyOptions = {
  assertWritablePath?: (request: {
    isLinkFollowed: boolean
    path: string
  }) => void
  onProgress?: (event: CopyProgressEvent) => void
  signal?: AbortSignal
  isOverwriteAllowed?: boolean
}

const TEMP_SUFFIX = ".muxmagic.tmp"

// Best-effort cleanup — ignore ENOENT (already gone) and any other
// unlink error. Cleanup failures must not mask the primary error the
// caller is about to receive.
const safeUnlink = async (path: string) => {
  try {
    await unlink(path)
  } catch {
    // intentional swallow
  }
}

const buildExistsError = (destination: string) => {
  const error = new Error(
    `Refusing to overwrite existing destination: ${destination}`,
  ) as Error & { code: string }
  error.code = "EEXIST"
  return error
}

const ensureDestinationWritable = async (
  destination: string,
  isOverwriteAllowed: boolean,
) => {
  try {
    await stat(destination)
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return false
    throw error
  }
  if (!isOverwriteAllowed)
    throw buildExistsError(destination)
  return true
}

const buildAbortError = (signal: AbortSignal) =>
  signal.reason instanceof Error
    ? signal.reason
    : new Error("aborted")

// A function, so the check does not narrow `signal.aborted` for the
// later post-copy check in aclSafeCopyFile.
const throwIfAborted = (
  signal: AbortSignal | undefined,
) => {
  if (signal?.aborted === true) {
    throw buildAbortError(signal)
  }
}

const buildSourceIsTempError = (source: string) => {
  const error = new Error(
    `Refusing to copy a file onto its own temporary path: ${source}`,
  ) as Error & { code: string }
  error.code = "EINVAL"
  return error
}

// The temp path is the copy's own scratch name, and the copy removes
// whatever sits there. A source that is that same file (copying
// `X.muxmagic.tmp` onto `X`, or the same file reached through another
// path) would be deleted, so it is refused before anything on disk
// changes. The file identity is read as bigint, because a 64-bit file
// ID loses precision as a number, and it is skipped when the file
// system reports no inode (0), where every file would look identical.
const assertTempIsNotSource = async ({
  source,
  tempPath,
}: {
  source: string
  tempPath: string
}) => {
  if (resolve(source) === resolve(tempPath)) {
    throw buildSourceIsTempError(source)
  }
  const [sourceStat, tempStat] = await Promise.all([
    stat(source, { bigint: true }),
    stat(tempPath, { bigint: true }).catch(
      (error: unknown) => {
        if (hasErrorCode(error, "ENOENT")) {
          return null
        }
        throw error
      },
    ),
  ])
  if (
    tempStat !== null &&
    sourceStat.ino !== 0n &&
    tempStat.dev === sourceStat.dev &&
    tempStat.ino === sourceStat.ino
  ) {
    throw buildSourceIsTempError(source)
  }
}

const streamTier = async ({
  source,
  destination,
  tempPath,
  options,
}: {
  source: string
  destination: string
  tempPath: string
  options: CopyOptions | undefined
}) => {
  const signal = options?.signal
  const onProgress = options?.onProgress

  if (onProgress === undefined) {
    await pipeline(
      createReadStream(source),
      createWriteStream(tempPath),
      signal === undefined ? {} : { signal },
    )
    return
  }

  const { size: totalBytes } = await stat(source)
  // The progress transform mutates a closed-over counter — same shape
  // the file had pre-refactor. Recomputing offsets per chunk would be
  // wasteful, and `let` is the established pattern here.
  let bytesWritten = 0
  const progressTransform = new Transform({
    transform(chunk, _encoding, callback) {
      bytesWritten += chunk.length
      onProgress({
        source,
        destination,
        bytesWritten,
        totalBytes,
      })
      callback(null, chunk)
    },
  })
  await pipeline(
    createReadStream(source),
    progressTransform,
    createWriteStream(tempPath),
    signal === undefined ? {} : { signal },
  )
}

// Tier 1: kernel block-copy via `fs.copyFile`. libuv routes this to
// `copy_file_range` / `sendfile` / `CopyFileExW` and `COPYFILE_FICLONE`
// requests a reflink on ZFS 2.2+/Btrfs/APFS (silent fallback to a
// regular block-copy elsewhere). Returns true when the bytes landed
// (including the recoverable-EPERM case where libuv's post-copy
// `fchmod` failed against NFSv4 ACLs but the file is complete).
// Returns false to signal "fall through to streaming tier". Throws
// for unrecoverable errors that streaming wouldn't fix (ENOSPC,
// EACCES, source ENOENT).
const kernelCopyTier = async (
  source: string,
  tempPath: string,
) => {
  try {
    await copyFile(
      source,
      tempPath,
      fsConstants.COPYFILE_FICLONE,
    )
    return true
  } catch (error) {
    if (hasErrorCode(error, "EPERM")) {
      // Some libuv versions chmod after copying, while others chmod
      // before the clone. Accept a complete post-copy result; otherwise
      // try content-only cloning without changing inherited permissions.
      // Verify size match before accepting — a genuine partial write
      // still needs the streaming fallback.
      const [sourceStat, tempStat] = await Promise.all([
        stat(source),
        stat(tempPath).catch(() => null),
      ])
      if (
        tempStat !== null &&
        tempStat.size === sourceStat.size
      ) {
        return true
      }
      await safeUnlink(tempPath)
      return tryLinuxClone({
        source,
        destination: tempPath,
      })
    }
    if (
      hasErrorCode(error, "ENOSPC") ||
      hasErrorCode(error, "ENOENT") ||
      hasErrorCode(error, "EACCES")
    ) {
      await safeUnlink(tempPath)
      throw error
    }
    await safeUnlink(tempPath)
    return false
  }
}

const emitCompletionEvent = async (
  source: string,
  destination: string,
  onProgress: (event: CopyProgressEvent) => void,
) => {
  const { size: totalBytes } = await stat(source)
  onProgress({
    source,
    destination,
    bytesWritten: totalBytes,
    totalBytes,
  })
}

/**
 * Atomically copies a single file from `source` to `destination`.
 *
 * Pipeline: pre-flight existence check → byte copy into a sibling
 * `<destination>.muxmagic.tmp` (kernel block-copy fast path with
 * streaming fallback) → `fs.rename` onto the canonical name. Same-
 * volume rename is an atomic metadata op — observers either see the
 * old file or the complete new file, never a partial. A crash leaves
 * at most a clearly-orphaned `*.muxmagic.tmp`, never a half-written
 * file under the real destination name.
 *
 * The deterministic temp suffix is intentional: a leftover from a
 * crashed prior run is recognizable, and the next attempt removes it
 * before copying (temps are inherently orphaned data, so this is the
 * desired recovery behavior). It is removed rather than overwritten
 * because a leftover temp of a read-only source is itself read-only.
 *
 * Built to work around an EPERM that libuv's `fs.copyFile` hits on
 * TrueNAS ZFS datasets configured with `aclmode=restricted` — the
 * `fchmod` fails against NFSv4 ACLs even when the mode is
 * unchanged. We treat "EPERM after a complete write" (verified by
 * source/destination size match) as success, and only fall through to
 * content-only Linux cloning or a streaming pipeline for genuine partial writes.
 *
 * Files only — does not handle directory copies. The destination's
 * parent directory must already exist; callers are expected to
 * `mkdir`-recursive first.
 */
export const aclSafeCopyFile = async (
  source: string,
  destination: string,
  options?: CopyOptions,
): Promise<void> => {
  const isOverwriteAllowed =
    options?.isOverwriteAllowed === true
  const tempPath = destination.concat(TEMP_SUFFIX)
  options?.assertWritablePath?.({
    isLinkFollowed: false,
    path: destination,
  })
  options?.assertWritablePath?.({
    isLinkFollowed: false,
    path: tempPath,
  })
  options?.assertWritablePath?.({
    isLinkFollowed: true,
    path: tempPath,
  })
  // A copy whose signal is already aborted changes nothing on disk and
  // reports the abort, not a later check's error.
  throwIfAborted(options?.signal)

  const hasExistingDestination =
    await ensureDestinationWritable(
      destination,
      isOverwriteAllowed,
    )

  const signal = options?.signal
  const onProgress = options?.onProgress

  await assertTempIsNotSource({ source, tempPath })

  try {
    // A temp left by an interrupted earlier copy is removed, not opened
    // for writing. The kernel tier gives the temp the source's mode, so
    // the temp of a read-only source (Blu-ray metadata, a 0444 file) is
    // read-only too, and opening it again for writing fails EACCES.
    // Removing the directory entry needs no write permission on the
    // file and never follows a link at that path. The check above
    // makes sure the entry is not the source.
    await safeUnlink(tempPath)

    // Always try the kernel block-copy first — it's dramatically
    // faster, and the streaming tier loses the speedup just to
    // animate a progress bar mid-file. When `onProgress` is set we
    // still want kernel-tier; the bar simply ticks per-file (one
    // completion event) instead of per-chunk.
    const isKernelCopyDone = await kernelCopyTier(
      source,
      tempPath,
    )

    if (!isKernelCopyDone) {
      await streamTier({
        source,
        destination,
        tempPath,
        options,
      })
    } else if (onProgress !== undefined) {
      await emitCompletionEvent(
        source,
        destination,
        onProgress,
      )
    }

    // Abort observed between byte-copy and rename: don't install a
    // freshly-written temp onto the canonical path. The single-
    // syscall kernel tier can't be interrupted mid-copy, so this is
    // the post-copy abort window.
    if (signal?.aborted === true) {
      await safeUnlink(tempPath)
      throw buildAbortError(signal)
    }

    // Renames over the destination without deleting it first, so a
    // failed rename leaves the old file in place.
    await renameOntoDestination({
      destinationPath: destination,
      hasExistingDestination,
      sourcePath: tempPath,
    })
  } catch (error) {
    await safeUnlink(tempPath)
    throw error
  }
}

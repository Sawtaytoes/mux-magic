import { spawn } from "node:child_process"
import { logInfo } from "@mux-magic/tools"
import { Observable, of } from "rxjs"
import { mkvInfoPath } from "../tools/appPaths.js"
import { getIsMatroskaFile } from "../tools/getIsMatroskaFile.js"
import { MEDIA_PROBE_TIMEOUT_MS } from "../tools/outboundTimeouts.js"
import {
  type BlockAdditionMapping,
  parseBlockAdditionMappings,
} from "../tools/parseBlockAdditionMappings.js"
import { treeKillOnUnsubscribe } from "./treeKillChild.js"

// Lists the block addition mappings (Dolby Vision `dvcC` / `dvvC`,
// `hvcE`, and others) in each track header of a Matroska file. See
// parseBlockAdditionMappings for why this reads mkvinfo rather than
// `mkvmerge --identify`. A non-Matroska file reports no mappings.
export const getBlockAdditionMappings = (
  filePath: string,
): Observable<BlockAdditionMapping[]> =>
  getIsMatroskaFile(filePath)
    ? new Observable<BlockAdditionMapping[]>((observer) => {
        // English output keeps the parsed labels stable under any
        // locale.
        const commandArgs = [
          "--ui-language",
          "en_US",
          filePath,
        ]

        logInfo(
          "MKVINFO",
          [mkvInfoPath].concat(commandArgs).join(" "),
        )

        const childProcess = spawn(mkvInfoPath, commandArgs)

        // A spawn failure (ENOENT, EACCES) must fail this file, not
        // crash the process through an unhandled 'error' event.
        childProcess.on("error", (error) => {
          observer.error(error)
        })

        const timeoutHandle = setTimeout(() => {
          observer.error(
            new Error(
              `mkvinfo timed out after ${MEDIA_PROBE_TIMEOUT_MS / 1000} seconds: ${filePath}`,
            ),
          )
        }, MEDIA_PROBE_TIMEOUT_MS)

        const stdoutChunks: Buffer[] = []
        const stderrChunks: string[] = []

        childProcess.stdout.on("data", (chunk: Buffer) => {
          stdoutChunks.push(chunk)
        })

        childProcess.stderr.on("data", (chunk: Buffer) => {
          stderrChunks.push(chunk.toString())
        })

        // Read the buffer in 'close', after stdout has drained; 'exit'
        // can fire while 'data' events are still pending.
        childProcess.on("close", (code) => {
          clearTimeout(timeoutHandle)

          // Killed by a signal: the subscriber went away.
          if (code === null) {
            observer.complete()
            return
          }

          // mkvtoolnix exits 1 for warnings and 2 for errors.
          // mkvinfo prints its error text, such as "No EBML head
          // found", on stdout, so the end of stdout explains a failure
          // when stderr is empty.
          if (code > 1) {
            const failureText = (
              stderrChunks.join("").trim() ||
              Buffer.concat(stdoutChunks)
                .toString("utf8")
                .trim()
                .split(/\r?\n/)
                .slice(-3)
                .join(" ")
            ).trim()

            observer.error(
              new Error(
                `mkvinfo exited with code ${code}`.concat(
                  failureText ? `: ${failureText}` : "",
                ),
              ),
            )
            return
          }

          observer.next(
            parseBlockAdditionMappings(
              Buffer.concat(stdoutChunks).toString("utf8"),
            ),
          )
          observer.complete()
        })

        const treeKillTeardown =
          treeKillOnUnsubscribe(childProcess)

        return () => {
          clearTimeout(timeoutHandle)
          treeKillTeardown()
        }
      })
    : of([])

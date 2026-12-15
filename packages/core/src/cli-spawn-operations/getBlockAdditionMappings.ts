import { defer, type Observable, of } from "rxjs"
import { getIsMatroskaFile } from "../tools/getIsMatroskaFile.js"
import { open } from "../tools/guardedFileWrites.js"
import {
  type BlockAdditionMapping,
  readMatroskaBlockAdditionMappings,
} from "../tools/parseMatroskaBlockAdditionMappings.js"

// Lists the block addition mappings (Dolby Vision `dvcC` / `dvvC`,
// `hvcE`, and others) in each track header of a Matroska file. It reads
// only the header elements, wherever the SeekHead says they are, so a
// Tracks element mkvpropedit moved to the end of the file is still read.
// See parseMatroskaBlockAdditionMappings for why neither mkvinfo nor
// `mkvmerge --identify` can do this. A non-Matroska file reports no
// mappings.
//
// It lives beside the spawn operations because it reads media files,
// the boundary vitest.setup.ts auto-mocks.
export const getBlockAdditionMappings = (
  filePath: string,
): Observable<BlockAdditionMapping[]> =>
  getIsMatroskaFile(filePath)
    ? defer(async () => {
        const fileHandle = await open(filePath, "r")

        try {
          return await readMatroskaBlockAdditionMappings(
            async ({ length, position }) => {
              const buffer = Buffer.alloc(length)
              const { bytesRead } = await fileHandle.read(
                buffer,
                0,
                length,
                position,
              )
              return buffer.subarray(0, bytesRead)
            },
          )
        } catch (error) {
          throw new Error(
            `Could not read the Matroska track headers of "${filePath}": ${error instanceof Error ? error.message : String(error)}`,
          )
        } finally {
          await fileHandle.close()
        }
      })
    : of([])

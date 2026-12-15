import { vol } from "memfs"
import { firstValueFrom } from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import {
  buildMovedTracksFile,
  dolbyVisionTracks,
} from "../tools/__fixtures__/matroskaHeaderBytes.js"

// This test exercises the real getBlockAdditionMappings against memfs,
// so it is unmocked here to override the global auto-mock from
// vitest.setup.ts.
vi.unmock("./getBlockAdditionMappings.js")

const { getBlockAdditionMappings } = await import(
  "./getBlockAdditionMappings.js"
)

describe(getBlockAdditionMappings.name, () => {
  beforeEach(() => {
    vol.reset()
  })

  test("reads hvcE from a file whose Tracks element mkvpropedit moved to the end", async () => {
    vol.mkdirSync("/media", { recursive: true })
    vol.writeFileSync(
      "/media/feature.mkv",
      buildMovedTracksFile({ tracks: dolbyVisionTracks() }),
    )

    expect(
      (
        await firstValueFrom(
          getBlockAdditionMappings("/media/feature.mkv"),
        )
      ).map(({ name }) => name),
    ).toEqual(["dvcC", "hvcE"])
  })

  test("reports no mappings for a non-Matroska file without reading it", async () => {
    expect(
      await firstValueFrom(
        getBlockAdditionMappings("/media/missing.mp4"),
      ),
    ).toEqual([])
  })

  test("names the file when it is not Matroska", async () => {
    vol.mkdirSync("/media", { recursive: true })
    vol.writeFileSync("/media/broken.mkv", "plain text")

    await expect(
      firstValueFrom(
        getBlockAdditionMappings("/media/broken.mkv"),
      ),
    ).rejects.toThrow(
      'Could not read the Matroska track headers of "/media/broken.mkv": No EBML header; not a Matroska file.',
    )
  })
})

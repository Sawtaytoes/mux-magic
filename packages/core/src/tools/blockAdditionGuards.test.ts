import { firstValueFrom, of } from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import type { BlockAdditionMapping } from "./parseMatroskaBlockAdditionMappings.js"

// getBlockAdditionMappings is auto-mocked globally in vitest.setup.ts.
const { getBlockAdditionMappings } = await import(
  "../cli-spawn-operations/getBlockAdditionMappings.js"
)
const {
  assertBlockAdditionMappingsKept,
  assertNoBlockAdditionMappings,
} = await import("./blockAdditionGuards.js")

const dolbyVisionMappings: BlockAdditionMapping[] = [
  {
    idType: 1685480259,
    name: "dvcC",
    trackId: 0,
    trackType: "video",
  },
  {
    idType: 1752589125,
    name: "hvcE",
    trackId: 0,
    trackType: "video",
  },
]

describe(assertNoBlockAdditionMappings.name, () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test("refuses a Dolby Vision file and names its mappings", async () => {
    vi.mocked(getBlockAdditionMappings).mockReturnValue(
      of(dolbyVisionMappings),
    )

    await expect(
      firstValueFrom(
        assertNoBlockAdditionMappings({
          commandName: "replaceFlacWithPcmAudio",
          filePath: "/media/feature.mkv",
        }),
      ),
    ).rejects.toThrow(
      'replaceFlacWithPcmAudio refuses "/media/feature.mkv": it has Matroska block additions (dvcC, hvcE)',
    )
  })

  test("passes a file without block additions through", async () => {
    vi.mocked(getBlockAdditionMappings).mockReturnValue(
      of([]),
    )

    expect(
      await firstValueFrom(
        assertNoBlockAdditionMappings({
          commandName: "replaceFlacWithPcmAudio",
          filePath: "/media/episode.mkv",
        }),
      ),
    ).toBe("/media/episode.mkv")
  })
})

describe(assertBlockAdditionMappingsKept.name, () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test("fails when the output lost hvcE", async () => {
    vi.mocked(getBlockAdditionMappings).mockImplementation(
      (filePath) =>
        of(
          filePath === "/media/feature.mkv"
            ? dolbyVisionMappings
            : dolbyVisionMappings.slice(0, 1),
        ),
    )

    await expect(
      firstValueFrom(
        assertBlockAdditionMappingsKept({
          commandName: "reorderTracks",
          keptTrackIds: [0, 1],
          outputFilePath:
            "/media/REORDERED-TRACKS/feature.mkv",
          sourceFilePath: "/media/feature.mkv",
        }),
      ),
    ).rejects.toThrow(
      'reorderTracks output "/media/REORDERED-TRACKS/feature.mkv" lost Matroska block additions (hvcE)',
    )
  })

  test("emits the output path when every mapping survived", async () => {
    vi.mocked(getBlockAdditionMappings).mockReturnValue(
      of(dolbyVisionMappings),
    )

    expect(
      await firstValueFrom(
        assertBlockAdditionMappingsKept({
          commandName: "reorderTracks",
          keptTrackIds: [0, 1],
          outputFilePath:
            "/media/REORDERED-TRACKS/feature.mkv",
          sourceFilePath: "/media/feature.mkv",
        }),
      ),
    ).toBe("/media/REORDERED-TRACKS/feature.mkv")
  })
})

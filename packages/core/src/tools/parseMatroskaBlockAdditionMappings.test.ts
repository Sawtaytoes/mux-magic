import { describe, expect, test, vi } from "vitest"
import {
  blockAdditionMapping,
  buildInlineTracksFile,
  buildMovedTracksFile,
  cluster,
  dolbyVisionConfigurationType,
  dolbyVisionTracks,
  ebmlHeader,
  element,
  matroskaIds,
  seekHead,
  trackEntry,
} from "./__fixtures__/matroskaHeaderBytes.js"
import {
  findLostBlockAdditionMappings,
  readMatroskaBlockAdditionMappings,
} from "./parseMatroskaBlockAdditionMappings.js"

const readFrom =
  (fileBytes: Buffer) =>
  async ({
    length,
    position,
  }: {
    length: number
    position: number
  }) =>
    fileBytes.subarray(position, position + length)

const describeMappings = (
  mappings: Awaited<
    ReturnType<typeof readMatroskaBlockAdditionMappings>
  >,
) =>
  mappings.map(
    ({ name, trackId, trackType }) =>
      `${trackId}:${trackType}:${name}`,
  )

describe(readMatroskaBlockAdditionMappings.name, () => {
  test("reads dvcC and hvcE from a Tracks element before the first cluster", async () => {
    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(
            buildInlineTracksFile(dolbyVisionTracks()),
          ),
        ),
      ),
    ).toEqual(["0:video:dvcC", "0:video:hvcE"])
  })

  test("reads a Tracks element that mkvpropedit moved behind the clusters", async () => {
    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(
            buildMovedTracksFile({
              tracks: dolbyVisionTracks(),
            }),
          ),
        ),
      ),
    ).toEqual(["0:video:dvcC", "0:video:hvcE"])
  })

  test("follows a SeekHead that points to a second SeekHead", async () => {
    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(
            buildMovedTracksFile({
              isSeekHeadChained: true,
              tracks: dolbyVisionTracks(),
            }),
          ),
        ),
      ),
    ).toEqual(["0:video:dvcC", "0:video:hvcE"])
  })

  test("reports only dvcC for an ffmpeg-written file, which has no hvcE", async () => {
    const ffmpegTracks = element(
      matroskaIds.tracks,
      trackEntry({
        mappings: [
          blockAdditionMapping({
            idType: dolbyVisionConfigurationType,
          }),
        ],
        trackNumber: 1,
        trackType: 1,
      }),
    )

    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(buildInlineTracksFile(ffmpegTracks)),
        ),
      ),
    ).toEqual(["0:video:dvcC"])
  })

  test("numbers tracks in file order and names unknown types", async () => {
    const tracks = element(
      matroskaIds.tracks,
      trackEntry({ trackNumber: 1, trackType: 2 }),
      trackEntry({ trackNumber: 2, trackType: 0x11 }),
      trackEntry({
        mappings: [
          blockAdditionMapping({ idType: 4 }),
          blockAdditionMapping({ idType: 999 }),
          blockAdditionMapping({
            idName: "custom side data",
            idType: 998,
          }),
          blockAdditionMapping({ idName: "name only" }),
        ],
        trackNumber: 3,
        trackType: 1,
      }),
    )

    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(buildInlineTracksFile(tracks)),
        ),
      ),
    ).toEqual([
      "2:video:ITU-T T.35",
      "2:video:ID type 999",
      "2:video:custom side data",
      "2:video:name only",
    ])
  })

  test("returns no mappings for a file without block additions", async () => {
    expect(
      await readMatroskaBlockAdditionMappings(
        readFrom(
          buildInlineTracksFile(
            element(
              matroskaIds.tracks,
              trackEntry({ trackNumber: 1, trackType: 1 }),
            ),
          ),
        ),
      ),
    ).toEqual([])
  })

  test("reads a SeekHead with tens of thousands of entries without overflowing the stack", async () => {
    // mkvmerge --clusters-in-meta-seek names every cluster in a
    // SeekHead.
    const buildSeekHead = (
      tracksRelativePosition: number,
    ) =>
      seekHead(
        [
          {
            id: matroskaIds.tracks,
            relativePosition: tracksRelativePosition,
          },
        ].concat(
          Array.from({ length: 20_000 }, () => ({
            id: matroskaIds.cluster,
            relativePosition: 0,
          })),
        ),
      )
    const tracksRelativePosition =
      buildSeekHead(0).length + cluster().length

    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(
            Buffer.concat([
              ebmlHeader(),
              element(
                matroskaIds.segment,
                buildSeekHead(tracksRelativePosition),
                cluster(),
                dolbyVisionTracks(),
              ),
            ]),
          ),
        ),
      ),
    ).toEqual(["0:video:dvcC", "0:video:hvcE"])
  })

  test("reads a SeekHead that names itself thousands of times without overflowing the stack", async () => {
    expect(
      describeMappings(
        await readMatroskaBlockAdditionMappings(
          readFrom(
            Buffer.concat([
              ebmlHeader(),
              element(
                matroskaIds.segment,
                seekHead(
                  Array.from({ length: 20_000 }, () => ({
                    id: matroskaIds.seekHead,
                    relativePosition: 0,
                  })),
                ),
                dolbyVisionTracks(),
                cluster(),
              ),
            ]),
          ),
        ),
      ),
    ).toEqual(["0:video:dvcC", "0:video:hvcE"])
  })

  test("stops following SeekHeads once one names a Tracks element that reads", async () => {
    const unreadSeekHeadRelativePosition = 1_000_000
    const buildFile = (tracksRelativePosition: number) =>
      Buffer.concat([
        ebmlHeader(),
        element(
          matroskaIds.segment,
          seekHead([
            {
              id: matroskaIds.tracks,
              relativePosition: tracksRelativePosition,
            },
            {
              id: matroskaIds.seekHead,
              relativePosition:
                unreadSeekHeadRelativePosition,
            },
          ]),
          cluster(),
          dolbyVisionTracks(),
        ),
      ])
    const tracksRelativePosition =
      seekHead([
        { id: matroskaIds.tracks, relativePosition: 0 },
        { id: matroskaIds.seekHead, relativePosition: 0 },
      ]).length + cluster().length
    const fileBytes = buildFile(tracksRelativePosition)
    const readBytes = vi.fn(readFrom(fileBytes))

    const mappings =
      await readMatroskaBlockAdditionMappings(readBytes)

    expect(describeMappings(mappings)).toEqual([
      "0:video:dvcC",
      "0:video:hvcE",
    ])
    expect(
      readBytes.mock.calls
        .map(([{ position }]) => position)
        .filter((position) => position > fileBytes.length),
    ).toEqual([])
  })

  test("refuses a file that ends inside its Tracks element", async () => {
    const fileBytes = buildMovedTracksFile({
      tracks: dolbyVisionTracks(),
    })

    await expect(
      readMatroskaBlockAdditionMappings(
        readFrom(
          fileBytes.subarray(0, fileBytes.length - 5),
        ),
      ),
    ).rejects.toThrow(
      "Matroska element 0x1654ae6b is cut short: the file ends 5 bytes early.",
    )
  })

  test("refuses a file that is not Matroska", async () => {
    await expect(
      readMatroskaBlockAdditionMappings(
        readFrom(Buffer.from("not a Matroska file at all")),
      ),
    ).rejects.toThrow("not a Matroska file")
  })
})

describe(findLostBlockAdditionMappings.name, () => {
  const sourceMappings = [
    {
      idType: 0x64766343,
      name: "dvcC",
      trackId: 0,
      trackType: "video",
    },
    {
      idType: 0x68766345,
      name: "hvcE",
      trackId: 0,
      trackType: "video",
    },
  ]

  test("reports hvcE when an ffmpeg remux dropped it", () => {
    expect(
      findLostBlockAdditionMappings({
        keptTrackIds: [0, 1],
        outputMappings: sourceMappings.slice(0, 1),
        sourceMappings,
      }),
    ).toEqual(["hvcE"])
  })

  test("reports nothing when the output kept every mapping on a new track ID", () => {
    expect(
      findLostBlockAdditionMappings({
        keptTrackIds: [0],
        outputMappings: sourceMappings.map((mapping) => ({
          ...mapping,
          trackId: 3,
        })),
        sourceMappings,
      }),
    ).toEqual([])
  })

  test("ignores mappings on a track the command was asked to drop", () => {
    expect(
      findLostBlockAdditionMappings({
        keptTrackIds: [1],
        outputMappings: [],
        sourceMappings,
      }),
    ).toEqual([])
  })
})

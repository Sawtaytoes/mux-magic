import { describe, expect, test } from "vitest"
import {
  findLostBlockAdditionMappings,
  parseBlockAdditionMappings,
} from "./parseBlockAdditionMappings.js"

// The shape `mkvinfo` prints for a Dolby Vision profile 7 FEL file:
// a video track with `dvcC` and `hvcE` mappings, then an audio track.
// The extra data is shortened; the parser does not read it.
const dolbyVisionProfile7Listing = `+ EBML head
|+ Segment information
|+ Tracks
| + Track
|  + Track number: 1 (track ID for mkvmerge & mkvextract: 0)
|  + Track UID: 1
|  + Track type: video
|  + Maximum block additional ID: 1
|  + Codec ID: V_MPEGH/ISO/HEVC
|  + Video track
|   + Pixel width: 3840
|   + Pixel height: 2160
|  + Block addition mapping
|   + Block addition ID type: 1685480259 (dvcC)
|   + Block addition ID extra data: length 24, data: 0x01 0x00
|  + Block addition mapping
|   + Block addition ID type: 1752589125 (hvcE)
|   + Block addition ID extra data: length 522, data: 0x01 0x22
| + Track
|  + Track number: 2 (track ID for mkvmerge & mkvextract: 1)
|  + Track UID: 2
|  + Track type: audio
|  + Codec ID: A_DTS
|+ Chapters
|+ Cluster
`

// The same file after an ffmpeg (Lavf) remux: `hvcE` is gone.
const ffmpegRemuxListing = `+ EBML head
|+ Segment information
| + Writing application: Lavf61.7.103
|+ Tracks
| + Track
|  + Track number: 1 (track ID for mkvmerge & mkvextract: 0)
|  + Track type: video
|  + Block addition mapping
|   + Block addition ID type: 1685480259 (dvcC)
| + Track
|  + Track number: 2 (track ID for mkvmerge & mkvextract: 1)
|  + Track type: audio
|+ Cluster
`

describe(parseBlockAdditionMappings.name, () => {
  test("lists each Dolby Vision mapping with its track", () => {
    expect(
      parseBlockAdditionMappings(
        dolbyVisionProfile7Listing,
      ),
    ).toEqual([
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
    ])
  })

  test("returns no mappings for a file without block additions", () => {
    expect(
      parseBlockAdditionMappings(`+ EBML head
|+ Tracks
| + Track
|  + Track number: 1 (track ID for mkvmerge & mkvextract: 0)
|  + Track type: video
|  + Codec ID: V_MPEG4/ISO/AVC
|+ Cluster
`),
    ).toEqual([])
  })

  test("reads Windows line endings", () => {
    expect(
      parseBlockAdditionMappings(
        dolbyVisionProfile7Listing.replaceAll("\n", "\r\n"),
      ).map(({ name }) => name),
    ).toEqual(["dvcC", "hvcE"])
  })

  test("names a mapping of an unknown type by its number, or by its ID name", () => {
    expect(
      parseBlockAdditionMappings(`|+ Tracks
| + Track
|  + Track number: 3 (track ID for mkvmerge & mkvextract: 2)
|  + Track type: video
|  + Block addition mapping
|   + Block addition ID type: 4
|  + Block addition mapping
|   + Block addition ID name: custom side data
`),
    ).toEqual([
      {
        idType: 4,
        name: "ID type 4",
        trackId: 2,
        trackType: "video",
      },
      {
        idType: null,
        name: "custom side data",
        trackId: 2,
        trackType: "video",
      },
    ])
  })
})

describe(findLostBlockAdditionMappings.name, () => {
  const sourceMappings = parseBlockAdditionMappings(
    dolbyVisionProfile7Listing,
  )

  test("reports hvcE when an ffmpeg remux dropped it", () => {
    expect(
      findLostBlockAdditionMappings({
        keptTrackIds: [0, 1],
        outputMappings: parseBlockAdditionMappings(
          ffmpegRemuxListing,
        ),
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

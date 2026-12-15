// Builds tiny Matroska files, header elements only, for tests of the
// block addition reader. No media payload: a Cluster is an empty
// element that marks where the header region ends.

const encodeSize = (size: number) =>
  // An 8-byte size: marker 0x01, then 7 bytes of value.
  Buffer.from(
    [0x01].concat(
      [48, 40, 32, 24, 16, 8, 0].map(
        (shift) => Math.floor(size / 2 ** shift) % 256,
      ),
    ),
  )

const encodeId = (id: number) =>
  Buffer.from(
    [24, 16, 8, 0]
      .map((shift) => Math.floor(id / 2 ** shift) % 256)
      .filter(
        (byte, index, bytes) =>
          byte !== 0 ||
          bytes.slice(0, index).some((earlier) => earlier !== 0),
      ),
  )

export const element = (
  id: number,
  ...children: Buffer[]
): Buffer => {
  const data = Buffer.concat(children)
  return Buffer.concat([encodeId(id), encodeSize(data.length), data])
}

export const unsignedInteger = (value: number) =>
  Buffer.from(
    [24, 16, 8, 0].map(
      (shift) => Math.floor(value / 2 ** shift) % 256,
    ),
  )

export const matroskaIds = {
  blockAddIdName: 0x41a4,
  blockAddIdType: 0x41e7,
  blockAdditionMapping: 0x41e4,
  cluster: 0x1f43b675,
  ebmlHeader: 0x1a45dfa3,
  ebmlVoid: 0xec,
  seek: 0x4dbb,
  seekHead: 0x114d9b74,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  segment: 0x18538067,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  tracks: 0x1654ae6b,
  trackType: 0x83,
}

// `dvcC` and `hvcE` as BlockAddIDType numbers.
export const dolbyVisionConfigurationType = 0x64766343
export const enhancementLayerConfigurationType = 0x68766345

export const blockAdditionMapping = ({
  idName,
  idType,
}: {
  idName?: string
  idType?: number
}) =>
  element(
    matroskaIds.blockAdditionMapping,
    ...(idType === undefined
      ? []
      : [element(matroskaIds.blockAddIdType, unsignedInteger(idType))]),
    ...(idName === undefined
      ? []
      : [element(matroskaIds.blockAddIdName, Buffer.from(idName))]),
  )

export const trackEntry = ({
  mappings = [],
  trackNumber,
  trackType,
}: {
  mappings?: Buffer[]
  trackNumber: number
  trackType: number
}) =>
  element(
    matroskaIds.trackEntry,
    element(matroskaIds.trackNumber, unsignedInteger(trackNumber)),
    element(matroskaIds.trackType, unsignedInteger(trackType)),
    ...mappings,
  )

// A Dolby Vision profile 7 video track, then an audio track.
export const dolbyVisionTracks = () =>
  element(
    matroskaIds.tracks,
    trackEntry({
      mappings: [
        blockAdditionMapping({
          idType: dolbyVisionConfigurationType,
        }),
        blockAdditionMapping({
          idType: enhancementLayerConfigurationType,
        }),
      ],
      trackNumber: 1,
      trackType: 1,
    }),
    trackEntry({ trackNumber: 2, trackType: 2 }),
  )

export const ebmlHeader = () =>
  element(matroskaIds.ebmlHeader, Buffer.from("webm-test"))

export const seekHead = (
  entries: Array<{ id: number; relativePosition: number }>,
) =>
  element(
    matroskaIds.seekHead,
    ...entries.map(({ id, relativePosition }) =>
      element(
        matroskaIds.seek,
        element(matroskaIds.seekId, unsignedInteger(id)),
        element(
          matroskaIds.seekPosition,
          unsignedInteger(relativePosition),
        ),
      ),
    ),
  )

export const cluster = () =>
  element(matroskaIds.cluster, Buffer.alloc(32))

// Tracks right after the SeekHead, before the first cluster: how
// mkvmerge writes a file.
export const buildInlineTracksFile = (tracks: Buffer) =>
  Buffer.concat([
    ebmlHeader(),
    element(matroskaIds.segment, tracks, cluster()),
  ])

// Tracks after the clusters, named only by the SeekHead: how a file
// looks after mkvpropedit outgrew the original Tracks space and turned
// it into an EBML Void. Plain mkvinfo lists no tracks for such a file.
export const buildMovedTracksFile = ({
  isSeekHeadChained = false,
  tracks,
}: {
  isSeekHeadChained?: boolean
  tracks: Buffer
}) => {
  const placeholderSeekHead = seekHead([
    { id: matroskaIds.tracks, relativePosition: 0 },
  ])
  const voidElement = element(
    matroskaIds.ebmlVoid,
    Buffer.alloc(40),
  )
  const firstSeekHeadLength = placeholderSeekHead.length
  const tracksRelativePosition =
    firstSeekHeadLength + voidElement.length + cluster().length

  if (!isSeekHeadChained) {
    return Buffer.concat([
      ebmlHeader(),
      element(
        matroskaIds.segment,
        seekHead([
          {
            id: matroskaIds.tracks,
            relativePosition: tracksRelativePosition,
          },
        ]),
        voidElement,
        cluster(),
        tracks,
      ),
    ])
  }

  // The first SeekHead names a second SeekHead at the end, which names
  // the Tracks element.
  const secondSeekHeadRelativePosition =
    tracksRelativePosition + tracks.length

  return Buffer.concat([
    ebmlHeader(),
    element(
      matroskaIds.segment,
      seekHead([
        {
          id: matroskaIds.seekHead,
          relativePosition: secondSeekHeadRelativePosition,
        },
      ]),
      voidElement,
      cluster(),
      tracks,
      seekHead([
        {
          id: matroskaIds.tracks,
          relativePosition: tracksRelativePosition,
        },
      ]),
    ),
  ])
}

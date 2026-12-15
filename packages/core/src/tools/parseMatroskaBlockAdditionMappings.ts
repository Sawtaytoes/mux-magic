// Matroska stores Dolby Vision configuration (`dvcC` / `dvvC`), the
// enhancement-layer HEVC configuration (`hvcE`), and other per-track
// side data as "block addition mappings" in each track header. mkvmerge
// keeps them. ffmpeg (Lavf) keeps `dvcC` but drops `hvcE`, so a player
// no longer sees the Dolby Vision enhancement layer.
//
// Neither `mkvmerge --identify` nor ffprobe reports `hvcE`, and plain
// `mkvinfo` stops at the first cluster. mkvpropedit moves the Tracks
// element behind the clusters when an edit outgrows its space, and then
// `mkvinfo` lists no tracks at all. So this reads the Matroska header
// itself: the Segment's SeekHead says where the Tracks element is,
// wherever it sits in the file.

export type BlockAdditionMapping = {
  // The numeric `BlockAddIDType`, such as 1685480259 for `dvcC`, or
  // null when the mapping has none.
  idType: number | null
  // The four-character code of the type, such as `dvcC`, or the
  // `BlockAddIDName`, or `ID type <number>`.
  name: string
  // The track ID mkvmerge and mkvextract use (0-based track order).
  trackId: number
  trackType: string
}

// Reads `length` bytes at `position`; returns fewer at end of file.
export type ReadBytes = (props: {
  length: number
  position: number
}) => Promise<Buffer>

type ElementHeader = {
  dataSize: number | null
  dataStart: number
  id: number
}

const ebmlHeaderId = 0x1a45dfa3
const segmentId = 0x18538067
const seekHeadId = 0x114d9b74
const seekId = 0x4dbb
const seekIdId = 0x53ab
const seekPositionId = 0x53ac
const tracksId = 0x1654ae6b
const clusterId = 0x1f43b675
const trackEntryId = 0xae
const trackTypeId = 0x83
const blockAdditionMappingId = 0x41e4
const blockAddIdTypeId = 0x41e7
const blockAddIdNameId = 0x41a4

// A header element larger than this is not a real SeekHead or Tracks
// element; refusing it keeps a corrupt size from allocating gigabytes.
const maximumHeaderElementSize = 64 * 1024 * 1024

// How many top-level elements to step over before giving up on finding
// the first cluster.
const maximumTopLevelElements = 256

const trackTypeNames = new Map<number, string>([
  [1, "video"],
  [2, "audio"],
  [3, "complex"],
  [0x10, "logo"],
  [0x11, "subtitles"],
  [0x12, "buttons"],
  [0x20, "control"],
  [0x21, "metadata"],
])

const getVariableIntegerLength = (firstByte: number) =>
  firstByte === 0 ? 0 : 8 - Math.floor(Math.log2(firstByte))

// Reads an EBML element ID (marker bits kept, as the specification
// writes IDs) and its data size (marker removed; all ones is unknown).
export const readElementHeader = ({
  buffer,
  offset,
}: {
  buffer: Buffer
  offset: number
}): (ElementHeader & { headerLength: number }) | null => {
  if (offset >= buffer.length) {
    return null
  }

  const idLength = getVariableIntegerLength(buffer[offset])

  if (
    idLength === 0 ||
    idLength > 4 ||
    offset + idLength >= buffer.length
  ) {
    return null
  }

  const sizeOffset = offset + idLength
  const sizeLength = getVariableIntegerLength(
    buffer[sizeOffset],
  )

  if (
    sizeLength === 0 ||
    sizeOffset + sizeLength > buffer.length
  ) {
    return null
  }

  const id = Array.from(
    buffer.subarray(offset, sizeOffset),
  ).reduce((value, byte) => value * 256 + byte, 0)

  const sizeBytes = Array.from(
    buffer.subarray(sizeOffset, sizeOffset + sizeLength),
  )
  const firstSizeByte = sizeBytes[0] & (0xff >> sizeLength)
  const isUnknownSize =
    firstSizeByte === 0xff >> sizeLength &&
    sizeBytes.slice(1).every((byte) => byte === 0xff)

  const dataSize = sizeBytes
    .slice(1)
    .reduce(
      (value, byte) => value * 256 + byte,
      firstSizeByte,
    )

  return {
    dataSize: isUnknownSize ? null : dataSize,
    dataStart: sizeOffset + sizeLength,
    headerLength: idLength + sizeLength,
    id,
  }
}

type ChildElement = {
  data: Buffer
  id: number
}

// Yields each child element in an element's data. Stops at the first
// child that does not fit, which only a damaged file has. This walks
// byte offsets, not an array, and a recursive walk would overflow the
// stack on a SeekHead with thousands of entries.
function* generateChildElements(
  buffer: Buffer,
): Generator<ChildElement> {
  let offset = 0

  while (offset < buffer.length) {
    const header = readElementHeader({ buffer, offset })

    if (
      header === null ||
      header.dataSize === null ||
      header.dataStart + header.dataSize > buffer.length
    ) {
      return
    }

    const dataEnd = header.dataStart + header.dataSize

    yield {
      data: buffer.subarray(header.dataStart, dataEnd),
      id: header.id,
    }

    offset = dataEnd
  }
}

export const readChildElements = (buffer: Buffer) =>
  Array.from(generateChildElements(buffer))

const readUnsignedInteger = (data: Buffer) =>
  Array.from(data).reduce(
    (value, byte) => value * 256 + byte,
    0,
  )

const getFourCharacterCode = (idType: number) => {
  const characters = [24, 16, 8, 0].map(
    (shift) => Math.floor(idType / 2 ** shift) % 256,
  )

  return idType >= 2 ** 24 &&
    characters.every((code) => code >= 0x20 && code <= 0x7e)
    ? String.fromCharCode(...characters)
    : null
}

const knownIdTypeNames = new Map<number, string>([
  [4, "ITU-T T.35"],
])

const parseBlockAdditionMapping = ({
  data,
  trackId,
  trackType,
}: {
  data: Buffer
  trackId: number
  trackType: string
}): BlockAdditionMapping => {
  const children = readChildElements(data)

  const idTypeElement = children.find(
    ({ id }) => id === blockAddIdTypeId,
  )
  const idNameElement = children.find(
    ({ id }) => id === blockAddIdNameId,
  )

  const idType = idTypeElement
    ? readUnsignedInteger(idTypeElement.data)
    : null
  const idName = idNameElement
    ? idNameElement.data
        .toString("utf8")
        .replace(/\0+$/, "")
    : null

  return {
    idType,
    name:
      (idType === null
        ? null
        : (getFourCharacterCode(idType) ??
          knownIdTypeNames.get(idType))) ??
      idName ??
      (idType === null ? "unnamed" : `ID type ${idType}`),
    trackId,
    trackType,
  }
}

// Lists every block addition mapping in the data of a Tracks element.
export const parseTracksBlockAdditionMappings = (
  tracksData: Buffer,
): BlockAdditionMapping[] =>
  readChildElements(tracksData)
    .filter(({ id }) => id === trackEntryId)
    .flatMap(({ data }, trackId) => {
      const children = readChildElements(data)
      const trackTypeElement = children.find(
        ({ id }) => id === trackTypeId,
      )
      const trackTypeNumber = trackTypeElement
        ? readUnsignedInteger(trackTypeElement.data)
        : 0
      const trackType =
        trackTypeNames.get(trackTypeNumber) ??
        `type ${trackTypeNumber}`

      return children
        .filter(({ id }) => id === blockAdditionMappingId)
        .map((child) =>
          parseBlockAdditionMapping({
            data: child.data,
            trackId,
            trackType,
          }),
        )
    })

const readHeaderAt = async ({
  position,
  readBytes,
}: {
  position: number
  readBytes: ReadBytes
}) =>
  readElementHeader({
    buffer: await readBytes({ length: 12, position }),
    offset: 0,
  })

const readElementData = async ({
  header,
  position,
  readBytes,
}: {
  header: ElementHeader
  position: number
  readBytes: ReadBytes
}) => {
  if (
    header.dataSize === null ||
    header.dataSize > maximumHeaderElementSize
  ) {
    throw new Error(
      `Matroska element 0x${header.id.toString(16)} has an unusable size.`,
    )
  }

  const data = await readBytes({
    length: header.dataSize,
    position: position + header.dataStart,
  })

  // A short read means the file ends inside this element. Parsing the
  // part that was read would report too few block additions.
  if (data.length < header.dataSize) {
    throw new Error(
      `Matroska element 0x${header.id.toString(16)} is cut short: the file ends ${header.dataSize - data.length} bytes early.`,
    )
  }

  return data
}

// SeekHead positions are relative to the start of the Segment's data.
const readSeekTargets = (seekHeadData: Buffer) =>
  readChildElements(seekHeadData)
    .filter(({ id }) => id === seekId)
    .map(({ data }) => {
      const children = readChildElements(data)
      const idElement = children.find(
        ({ id }) => id === seekIdId,
      )
      const positionElement = children.find(
        ({ id }) => id === seekPositionId,
      )

      return idElement && positionElement
        ? {
            id: readUnsignedInteger(idElement.data),
            relativePosition: readUnsignedInteger(
              positionElement.data,
            ),
          }
        : null
    })
    .filter((target) => target !== null)

type TopLevelScan = {
  seekHeadPositions: number[]
  tracksPositions: number[]
}

// Steps over the Segment's top-level elements up to the first cluster,
// noting where the SeekHead and Tracks elements are.
const scanTopLevelElements = async ({
  elementCount,
  position,
  readBytes,
  scan,
  segmentEnd,
}: {
  elementCount: number
  position: number
  readBytes: ReadBytes
  scan: TopLevelScan
  segmentEnd: number | null
}): Promise<TopLevelScan> => {
  if (
    elementCount >= maximumTopLevelElements ||
    (segmentEnd !== null && position >= segmentEnd)
  ) {
    return scan
  }

  const header = await readHeaderAt({ position, readBytes })

  if (
    header === null ||
    header.id === clusterId ||
    header.dataSize === null
  ) {
    return scan
  }

  return scanTopLevelElements({
    elementCount: elementCount + 1,
    position: position + header.dataStart + header.dataSize,
    readBytes,
    scan: {
      seekHeadPositions:
        header.id === seekHeadId
          ? scan.seekHeadPositions.concat(position)
          : scan.seekHeadPositions,
      tracksPositions:
        header.id === tracksId
          ? scan.tracksPositions.concat(position)
          : scan.tracksPositions,
    },
    segmentEnd,
  })
}

const readTracksAt = async ({
  position,
  readBytes,
}: {
  position: number
  readBytes: ReadBytes
}) => {
  const header = await readHeaderAt({ position, readBytes })

  return header?.id === tracksId
    ? readElementData({ header, position, readBytes })
    : null
}

const findFirstTracksData = async ({
  positions,
  readBytes,
}: {
  positions: number[]
  readBytes: ReadBytes
}): Promise<Buffer | null> => {
  const [position, ...otherPositions] = positions

  if (position === undefined) {
    return null
  }

  return (
    (await readTracksAt({ position, readBytes })) ??
    findFirstTracksData({
      positions: otherPositions,
      readBytes,
    })
  )
}

// Reads the Tracks element the SeekHeads name. A SeekHead can point to
// another SeekHead (mkvmerge writes a second one at the end of the file
// for many cluster entries, and mkvpropedit writes one when the first is
// full), so those are followed, in order, until a Tracks element reads.
const findTracksThroughSeekHeads = async ({
  readBytes,
  remainingSeekHeadPositions,
  segmentDataStart,
  visitedSeekHeadPositions,
}: {
  readBytes: ReadBytes
  remainingSeekHeadPositions: number[]
  segmentDataStart: number
  visitedSeekHeadPositions: number[]
}): Promise<Buffer | null> => {
  const [seekHeadPosition, ...otherPositions] =
    remainingSeekHeadPositions

  if (
    seekHeadPosition === undefined ||
    visitedSeekHeadPositions.length >= 8
  ) {
    return null
  }

  if (visitedSeekHeadPositions.includes(seekHeadPosition)) {
    return findTracksThroughSeekHeads({
      readBytes,
      remainingSeekHeadPositions: otherPositions,
      segmentDataStart,
      visitedSeekHeadPositions,
    })
  }

  const header = await readHeaderAt({
    position: seekHeadPosition,
    readBytes,
  })

  const targets =
    header?.id === seekHeadId
      ? readSeekTargets(
          await readElementData({
            header,
            position: seekHeadPosition,
            readBytes,
          }),
        )
      : []

  const getTargetPositions = (targetId: number) =>
    targets
      .filter(({ id }) => id === targetId)
      .map(
        ({ relativePosition }) =>
          segmentDataStart + relativePosition,
      )

  return (
    (await findFirstTracksData({
      positions: getTargetPositions(tracksId),
      readBytes,
    })) ??
    findTracksThroughSeekHeads({
      readBytes,
      // Each SeekHead is queued once, so a SeekHead that names itself
      // or repeats an entry cannot grow the queue.
      remainingSeekHeadPositions: otherPositions.concat(
        getTargetPositions(seekHeadId).filter(
          (position, index, positions) =>
            positions.indexOf(position) === index &&
            position !== seekHeadPosition &&
            !otherPositions.includes(position) &&
            !visitedSeekHeadPositions.includes(position),
        ),
      ),
      segmentDataStart,
      visitedSeekHeadPositions:
        visitedSeekHeadPositions.concat(seekHeadPosition),
    })
  )
}

// Reads the block addition mappings of every track in a Matroska file,
// touching only the header elements. Throws for a file that is not
// Matroska or has no Tracks element.
export const readMatroskaBlockAdditionMappings = async (
  readBytes: ReadBytes,
): Promise<BlockAdditionMapping[]> => {
  const ebmlHeader = await readHeaderAt({
    position: 0,
    readBytes,
  })

  if (
    ebmlHeader?.id !== ebmlHeaderId ||
    ebmlHeader.dataSize === null
  ) {
    throw new Error("No EBML header; not a Matroska file.")
  }

  const segmentPosition =
    ebmlHeader.dataStart + ebmlHeader.dataSize
  const segmentHeader = await readHeaderAt({
    position: segmentPosition,
    readBytes,
  })

  if (segmentHeader?.id !== segmentId) {
    throw new Error(
      "No Matroska Segment after the EBML header.",
    )
  }

  const segmentDataStart =
    segmentPosition + segmentHeader.dataStart

  const scan = await scanTopLevelElements({
    elementCount: 0,
    position: segmentDataStart,
    readBytes,
    scan: { seekHeadPositions: [], tracksPositions: [] },
    segmentEnd:
      segmentHeader.dataSize === null
        ? null
        : segmentDataStart + segmentHeader.dataSize,
  })

  // The SeekHead names the live Tracks element. A Tracks element found
  // before the first cluster is the fallback for a file with no
  // SeekHead entry for it.
  const tracksData =
    (await findTracksThroughSeekHeads({
      readBytes,
      remainingSeekHeadPositions: scan.seekHeadPositions,
      segmentDataStart,
      visitedSeekHeadPositions: [],
    })) ??
    (await findFirstTracksData({
      positions: scan.tracksPositions,
      readBytes,
    }))

  if (tracksData === null) {
    throw new Error("No Matroska Tracks element found.")
  }

  return parseTracksBlockAdditionMappings(tracksData)
}

// Counts each mapping name across the given tracks, so a source and an
// output can be compared even though a reorder changes the track IDs.
const countMappingNames = (
  mappings: BlockAdditionMapping[],
) =>
  mappings.reduce(
    (counts, { name }) =>
      counts.set(name, (counts.get(name) ?? 0) + 1),
    new Map<string, number>(),
  )

// Returns each mapping name the output has fewer of than the kept source
// tracks had, such as ["hvcE"] when ffmpeg dropped the enhancement-layer
// configuration. An empty result means every mapping survived.
export const findLostBlockAdditionMappings = ({
  keptTrackIds,
  outputMappings,
  sourceMappings,
}: {
  keptTrackIds: number[]
  outputMappings: BlockAdditionMapping[]
  sourceMappings: BlockAdditionMapping[]
}): string[] => {
  const outputCounts = countMappingNames(outputMappings)

  return Array.from(
    countMappingNames(
      sourceMappings.filter(({ trackId }) =>
        keptTrackIds.includes(trackId),
      ),
    ).entries(),
  )
    .filter(
      ([name, sourceCount]) =>
        (outputCounts.get(name) ?? 0) < sourceCount,
    )
    .map(([name]) => name)
}

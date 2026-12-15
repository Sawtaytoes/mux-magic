// Matroska stores Dolby Vision configuration (`dvcC` / `dvvC`), the
// enhancement-layer HEVC configuration (`hvcE`), and other per-track
// side data as "block addition mappings" in each track header. mkvmerge
// keeps them. ffmpeg (Lavf) does not know every mapping type and drops
// what it does not know: on a Dolby Vision profile 7 FEL file it drops
// `hvcE`, and older builds dropped `dvcC` too. A player then no longer
// sees the enhancement layer.
//
// `mkvmerge --identify` does not report these mappings, so they are read
// from `mkvinfo`'s header listing instead. Without `--verbose`, mkvinfo
// stops at the first cluster, so the listing is fast on any file size.

export type BlockAdditionMapping = {
  // The numeric `BlockAddIDType`, such as 1685480259 for `dvcC`.
  idType: number | null
  // The four-character name mkvinfo prints after the type, or the
  // `BlockAddIDName` when the mapping has one and no known type.
  name: string
  // The track ID mkvmerge and mkvextract use (0-based).
  trackId: number
  trackType: string
}

type ParseState = {
  currentTrackId: number | null
  currentTrackType: string
  mappings: BlockAdditionMapping[]
}

const trackStartPattern = /^\|\s?\+ Track$/
const trackNumberPattern =
  /\+ Track number: \d+ \(track ID for mkvmerge & mkvextract: (\d+)\)/
const trackTypePattern = /\+ Track type: (\S+)/
const mappingStartPattern = /\+ Block addition mapping$/
const mappingIdTypePattern =
  /\+ Block addition ID type: (\d+)(?: \(([^)]+)\))?/
const mappingIdNamePattern =
  /\+ Block addition ID name: (.+)$/

const getIsKnownTypeLabel = (
  label: string | undefined,
): label is string =>
  label !== undefined && label !== "unknown"

const updateLastMapping = ({
  mappings,
  update,
}: {
  mappings: BlockAdditionMapping[]
  update: (
    mapping: BlockAdditionMapping,
  ) => BlockAdditionMapping
}) =>
  mappings.length === 0
    ? mappings
    : mappings
        .slice(0, -1)
        .concat(update(mappings[mappings.length - 1]))

const parseLine = (
  state: ParseState,
  line: string,
): ParseState => {
  const trimmedLine = line.trimEnd()

  if (trackStartPattern.test(trimmedLine)) {
    return {
      ...state,
      currentTrackId: null,
      currentTrackType: "",
    }
  }

  const trackNumberMatch = trimmedLine.match(
    trackNumberPattern,
  )
  if (trackNumberMatch) {
    return {
      ...state,
      currentTrackId: Number(trackNumberMatch[1]),
    }
  }

  const trackTypeMatch = trimmedLine.match(trackTypePattern)
  if (trackTypeMatch) {
    return {
      ...state,
      currentTrackType: trackTypeMatch[1],
    }
  }

  if (mappingStartPattern.test(trimmedLine)) {
    return {
      ...state,
      mappings: state.mappings.concat({
        idType: null,
        name: "unnamed",
        trackId: state.currentTrackId ?? -1,
        trackType: state.currentTrackType,
      }),
    }
  }

  const idTypeMatch = trimmedLine.match(
    mappingIdTypePattern,
  )
  if (idTypeMatch) {
    return {
      ...state,
      mappings: updateLastMapping({
        mappings: state.mappings,
        update: (mapping) => ({
          ...mapping,
          idType: Number(idTypeMatch[1]),
          // mkvinfo prints "(unknown)" for a type it does not know.
          // Keep a `BlockAddIDName` read before this line, or name
          // the mapping by its number, so distinct unknown types stay
          // distinct.
          name: getIsKnownTypeLabel(idTypeMatch[2])
            ? idTypeMatch[2]
            : mapping.name === "unnamed"
              ? `ID type ${idTypeMatch[1]}`
              : mapping.name,
        }),
      }),
    }
  }

  const idNameMatch = trimmedLine.match(
    mappingIdNamePattern,
  )
  if (idNameMatch) {
    return {
      ...state,
      mappings: updateLastMapping({
        mappings: state.mappings,
        update: (mapping) =>
          mapping.idType === null ||
          mapping.name === `ID type ${mapping.idType}`
            ? { ...mapping, name: idNameMatch[1] }
            : mapping,
      }),
    }
  }

  return state
}

export const parseBlockAdditionMappings = (
  mkvInfoOutput: string,
): BlockAdditionMapping[] =>
  mkvInfoOutput.split(/\r?\n/).reduce(parseLine, {
    currentTrackId: null,
    currentTrackType: "",
    mappings: [],
  } satisfies ParseState as ParseState).mappings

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

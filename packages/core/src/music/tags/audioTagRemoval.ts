import { parseFile } from "music-metadata"
import {
  ApeTag,
  ByteVector,
  CombinedTag,
  type File,
  Id3v2Tag,
  Id3v2UserTextInformationFrame,
  Mpeg4AppleTag,
  StringType,
  type Tag,
  XiphComment,
} from "node-taglib-sharp"
import type { AudioTags } from "./audioTagFields.js"

export type AudioTagRemovalOptions = {
  fieldsToRemove?: string[]
  isAllTagsCleared?: boolean
  isEmbeddedPicturesCleared?: boolean
}

const isPictureField = (field: string) =>
  /^(APIC|PIC|METADATA_BLOCK_PICTURE|COVERART|COVERARTMIME|covr|Cover Art .*|Embedded Object.*)$/iu.test(
    field,
  )

const canonicalFieldsByNativeName: Record<
  string,
  keyof AudioTags
> = {
  TITLE: "title",
  TT2: "title",
  TP1: "artist",
  TP2: "albumArtist",
  TAL: "album",
  TYE: "date",
  TCO: "genres",
  TCM: "composer",
  COM: "comment",
  TIT2: "title",
  "©NAM": "title",
  ARTIST: "artist",
  TPE1: "artist",
  "©ART": "artist",
  ALBUMARTIST: "albumArtist",
  "ALBUM ARTIST": "albumArtist",
  TPE2: "albumArtist",
  AART: "albumArtist",
  ALBUM: "album",
  TALB: "album",
  "©ALB": "album",
  DATE: "date",
  TDRC: "date",
  TYER: "date",
  "©DAY": "date",
  GENRE: "genres",
  TCON: "genres",
  "©GEN": "genres",
  COMPOSER: "composer",
  TCOM: "composer",
  "©WRT": "composer",
  COMMENT: "comment",
  COMM: "comment",
  "©CMT": "comment",
  MUSICBRAINZ_ARTISTID: "musicBrainzArtistId",
  MUSICBRAINZ_ALBUMARTISTID: "musicBrainzAlbumArtistId",
  MUSICBRAINZ_ALBUMID: "musicBrainzReleaseId",
  MUSICBRAINZ_TRACKID: "musicBrainzRecordingId",
  MUSICBRAINZ_RELEASEGROUPID: "musicBrainzReleaseGroupId",
  ACOUSTID_ID: "acoustIdId",
  ACOUSTID_FINGERPRINT: "acoustIdFingerprint",
  TRACKNUMBER: "trackNumber",
  TRACKTOTAL: "totalTracks",
  TOTALTRACKS: "totalTracks",
  TRCK: "trackNumber",
  TRKN: "trackNumber",
  DISCNUMBER: "discNumber",
  DISCTOTAL: "totalDiscs",
  TOTALDISCS: "totalDiscs",
  TPOS: "discNumber",
  DISK: "discNumber",
  COMPILATION: "isCompilation",
  TCMP: "isCompilation",
  CPIL: "isCompilation",
}

const getCanonicalField = (field: string) =>
  canonicalFieldsByNativeName[
    field
      .replace(/^(TXXX:|----:com\.apple\.iTunes:)/iu, "")
      .replace(
        /^MusicBrainz (.+) Id$/iu,
        (_, name: string) =>
          `MUSICBRAINZ_${name.replaceAll(" ", "")}ID`,
      )
      .replace(/^Acoustid /iu, "ACOUSTID_")
      .toUpperCase()
  ]

const doesReplacementMatchEntry = ({
  field,
  value,
  tags,
}: {
  field: string
  value: unknown
  tags: AudioTags
}) => {
  if (
    ["TRCK", "TRKN", "TRK", "TPOS", "DISK", "TPA"].includes(
      field.toUpperCase(),
    )
  ) {
    const isDiscField = ["TPOS", "DISK", "TPA"].includes(
      field.toUpperCase(),
    )
    const number = isDiscField
      ? tags.discNumber
      : tags.trackNumber
    const total = isDiscField
      ? tags.totalDiscs
      : tags.totalTracks
    const [storedNumber, storedTotal = "0"] =
      String(value).split("/")
    return (
      (number !== undefined || total !== undefined) &&
      Number(storedNumber) === (number ?? 0) &&
      Number(storedTotal) === (total ?? 0)
    )
  }
  if (field.toUpperCase() === "UFID") {
    return (
      tags.musicBrainzRecordingId !== undefined &&
      typeof value === "object" &&
      value !== null &&
      "owner_identifier" in value &&
      value.owner_identifier === "http://musicbrainz.org" &&
      "identifier" in value &&
      value.identifier instanceof Uint8Array &&
      new TextDecoder().decode(value.identifier) ===
        tags.musicBrainzRecordingId
    )
  }
  const canonicalField = getCanonicalField(field)
  const replacement =
    canonicalField === undefined
      ? undefined
      : tags[canonicalField]
  if (replacement === undefined) {
    return false
  }
  if (
    canonicalField === "comment" &&
    typeof value === "object" &&
    value !== null &&
    "text" in value
  ) {
    return (
      (!("descriptor" in value) || !value.descriptor) &&
      value.text === replacement
    )
  }
  if (canonicalField === "isCompilation") {
    return (
      (value === true || value === 1 || value === "1") ===
      replacement
    )
  }
  const values = Array.isArray(replacement)
    ? replacement
    : [replacement]
  return values.some(
    (entry) => String(entry) === String(value),
  )
}

export const validateTagRemovalOptions = ({
  fieldsToRemove = [],
  isAllTagsCleared = false,
}: AudioTagRemovalOptions) => {
  if (isAllTagsCleared && fieldsToRemove.length > 0) {
    throw new Error(
      "Choose all tag fields or a named field list, not both",
    )
  }
  if (
    fieldsToRemove.some(
      (field) =>
        field.trim() === "" ||
        isPictureField(field) ||
        Array.from(field).some(
          (character) => character.charCodeAt(0) < 32,
        ),
    )
  ) {
    throw new Error(
      "Use nonempty native field names; remove pictures with isEmbeddedPicturesCleared",
    )
  }
}

// Native names come from music-metadata (BARCODE, TXXX:BARCODE, or
// ----:com.apple.iTunes:BARCODE). No guesses about unknown custom fields.
export const getTagRemovalFields = async ({
  filePath,
  tags = {},
  ...options
}: AudioTagRemovalOptions & {
  filePath: string
  tags?: AudioTags
}) => {
  validateTagRemovalOptions(options)
  if (
    !options.isAllTagsCleared &&
    !options.isEmbeddedPicturesCleared &&
    !options.fieldsToRemove?.length
  ) {
    return []
  }
  const metadata = await parseFile(filePath)
  const requestedFields = (
    options.fieldsToRemove ?? []
  ).map((field) => field.toLowerCase())
  const removedEntries = Object.entries(metadata.native)
    .flatMap(([format, entries]) =>
      entries.map((entry) => ({ ...entry, format })),
    )
    .filter(
      (entry) =>
        !isPictureField(entry.id) &&
        (options.isAllTagsCleared ||
          requestedFields.includes(entry.id.toLowerCase())),
    )
  if (
    !options.isAllTagsCleared &&
    removedEntries.some(
      (entry) =>
        !/^(vorbis|ID3v2\.[234]|iTunes|APEv2)$/u.test(
          entry.format,
        ),
    )
  ) {
    throw new Error(
      "Named removal is unsupported for one of this file's tag formats; use all-field clearing",
    )
  }
  return Array.from(
    new Set(
      removedEntries
        .filter(
          (entry) =>
            !doesReplacementMatchEntry({
              field: entry.id,
              value: entry.value,
              tags,
            }),
        )
        .map((entry) => `native:${entry.id}`),
    ),
  ).concat(
    options.isEmbeddedPicturesCleared &&
      (metadata.common.picture?.length ?? 0) > 0
      ? ["embeddedPictures"]
      : [],
  )
}

export const resolveNativeFieldsToRemove = async ({
  filePath,
  fieldsToRemove = [],
}: {
  filePath: string
  fieldsToRemove?: string[]
}) => {
  if (fieldsToRemove.length === 0) {
    return []
  }
  const requestedFields = fieldsToRemove.map((field) =>
    field.toLowerCase(),
  )
  const metadata = await parseFile(filePath)
  const matches = Object.entries(metadata.native).flatMap(
    ([format, entries]) =>
      entries
        .filter((entry) =>
          requestedFields.includes(entry.id.toLowerCase()),
        )
        .map((entry) => ({ field: entry.id, format })),
  )
  if (
    matches.some(
      (entry) =>
        !/^(vorbis|ID3v2\.[234]|iTunes|APEv2)$/u.test(
          entry.format,
        ),
    )
  ) {
    throw new Error(
      "Named removal is unsupported for one of this file's tag formats; use all-field clearing",
    )
  }
  return Array.from(
    new Set(matches.map((entry) => entry.field)),
  )
}

const getLeafTags = (tag: Tag): Tag[] =>
  tag instanceof CombinedTag
    ? tag.tags.flatMap(getLeafTags)
    : [tag]

const removeNativeField = ({
  tag,
  field,
}: {
  tag: Tag
  field: string
}) => {
  if (tag instanceof XiphComment) {
    tag.removeField(field)
  } else if (tag instanceof ApeTag) {
    tag.removeItem(field)
  } else if (tag instanceof Id3v2Tag) {
    tag.frames
      .filter((frame) =>
        frame instanceof Id3v2UserTextInformationFrame
          ? ["TXXX", "TXX"].includes(field.toUpperCase()) ||
            ["TXXX", "TXX"].some(
              (identifier) =>
                `${identifier}:${frame.description}`.toLowerCase() ===
                field.toLowerCase(),
            )
          : [
              frame.frameId.toString(),
              frame.frameId
                .render(tag.version)
                .toString(StringType.Latin1),
            ].some(
              (identifier) =>
                identifier.toLowerCase() ===
                field.toLowerCase(),
            ),
      )
      .forEach((frame) => {
        tag.removeFrame(frame)
      })
  } else if (tag instanceof Mpeg4AppleTag) {
    if (field.startsWith("----:")) {
      const [, mean, ...name] = field.split(":")
      if (!mean || name.length === 0) {
        throw new Error(
          "An iTunes field needs its mean and name",
        )
      }
      tag.setItunesStrings(mean, name.join(":"))
    } else if (field.length === 4) {
      tag.setQuickTimeData(
        ByteVector.fromString(field, StringType.Latin1),
        [],
      )
    } else {
      throw new Error(`Unsupported iTunes field: ${field}`)
    }
  }
}

export const applyTagRemoval = ({
  audioFile,
  fieldsToRemove = [],
  isAllTagsCleared = false,
  isEmbeddedPicturesCleared = false,
}: AudioTagRemovalOptions & { audioFile: File }) => {
  validateTagRemovalOptions({
    fieldsToRemove,
    isAllTagsCleared,
  })
  const leafTags = getLeafTags(audioFile.tag)
  const savedPictures = [audioFile.tag]
    .concat(leafTags)
    .map((tag) => ({ tag, pictures: tag.pictures }))
  if (isAllTagsCleared) {
    audioFile.tag.clear()
    if (!isEmbeddedPicturesCleared) {
      savedPictures.forEach(({ tag, pictures }) => {
        tag.pictures = pictures
      })
    }
  } else {
    leafTags.forEach((tag) => {
      fieldsToRemove.forEach((field) => {
        removeNativeField({ tag, field })
      })
    })
  }
  if (isEmbeddedPicturesCleared) {
    audioFile.tag.pictures = []
    leafTags.forEach((tag) => {
      tag.pictures = []
    })
  }
}

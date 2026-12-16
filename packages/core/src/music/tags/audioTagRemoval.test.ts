import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseFile } from "music-metadata"
import {
  ByteVector,
  File,
  Id3v2Tag,
  Id3v2UniqueFileIdentifierFrame,
  Id3v2UserTextInformationFrame,
  Mpeg4AppleTag,
  Picture,
  PictureType,
  StringType,
  TagTypes,
  XiphComment,
} from "node-taglib-sharp"
import { afterAll, expect, test, vi } from "vitest"
import { decodeAudioMd5 } from "../duplicates/audioContentHash.js"
import {
  type AudioFixtureFormat,
  generateAudioFixture,
  getIsFfmpegAvailable,
} from "../fixtures/generateAudioFixture.js"
import type { AudioTags } from "./audioTagFields.js"
import {
  getTagRemovalFields,
  validateTagRemovalOptions,
} from "./audioTagRemoval.js"
import { readAudioTags } from "./readAudioTags.js"
import { writeAudioTags } from "./writeAudioTags.js"

vi.unmock("node:fs")
vi.unmock("node:fs/promises")
vi.unmock("../../cli-spawn-operations/runFfmpeg.js")
vi.unmock("../../cli-spawn-operations/treeKillChild.js")

const isFfmpegMissing = !(await getIsFfmpegAvailable())
const directoryPath = await mkdtemp(
  join(tmpdir(), "tag-removal-"),
)
afterAll(async () => {
  await rm(directoryPath, { recursive: true })
})
const imageBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZkAAAAASUVORK5CYII=",
  "base64",
)
const formats: AudioFixtureFormat[] = [
  "flac",
  "mp3",
  "m4a",
  "opus",
  "wav",
  "aiff",
  "ogg",
]

const seedFile = async ({
  format,
  suffix,
}: {
  format: AudioFixtureFormat
  suffix: string
}) => {
  const filePath = await generateAudioFixture({
    format,
    outputPath: join(directoryPath, `${suffix}.${format}`),
  })
  await writeAudioTags({
    filePath,
    tags: {
      title: "Keep title",
      artist: "Keep artist",
      acoustIdId: "stale-id",
    },
  })
  const audioFile = File.createFromPath(filePath)
  try {
    const tag = audioFile.getTag(
      ["mp3", "wav", "aiff"].includes(format)
        ? TagTypes.Id3v2
        : format === "m4a"
          ? TagTypes.Apple
          : TagTypes.Xiph,
      true,
    )
    if (tag instanceof XiphComment) {
      tag.setFieldAsStrings("BARCODE", "stale-barcode")
    }
    if (tag instanceof Id3v2Tag) {
      tag.addFrame(
        Object.assign(
          Id3v2UserTextInformationFrame.fromDescription(
            "BARCODE",
          ),
          { text: ["stale-barcode"] },
        ),
      )
    }
    if (tag instanceof Mpeg4AppleTag) {
      tag.setItunesStrings(
        "com.apple.iTunes",
        "BARCODE",
        "stale-barcode",
      )
    }
    audioFile.tag.lyrics = "Stale lyrics"
    audioFile.tag.pictures = [
      Picture.fromFullData(
        ByteVector.fromByteArray(imageBytes),
        PictureType.FrontCover,
        "image/png",
        "Original cover",
      ),
    ]
    audioFile.save()
  } finally {
    audioFile.dispose()
  }
  return filePath
}

const barcodeField = (format: AudioFixtureFormat) =>
  ["mp3", "wav", "aiff"].includes(format)
    ? "TXXX:BARCODE"
    : format === "m4a"
      ? "----:com.apple.iTunes:BARCODE"
      : "BARCODE"

formats.forEach((format) => {
  test.skipIf(isFfmpegMissing)(
    `removes selected native fields in ${format}, preserving all other tags, pictures, and decoded audio`,
    async () => {
      const filePath = await seedFile({
        format,
        suffix: "named",
      })
      const audioHash = await decodeAudioMd5(filePath)
      const fieldsToRemove = [
        barcodeField(format).toLowerCase(),
      ]
      expect(
        await getTagRemovalFields({
          filePath,
          fieldsToRemove,
        }),
      ).toEqual([`native:${barcodeField(format)}`])
      await writeAudioTags({
        filePath,
        fieldsToRemove,
        tags: {},
      })
      const metadata = await parseFile(filePath)
      expect(
        Object.values(metadata.native)
          .flat()
          .some(
            (entry) => entry.id === barcodeField(format),
          ),
      ).toBe(false)
      expect(metadata.common.title).toBe("Keep title")
      expect(metadata.common.acoustid_id).toBe("stale-id")
      expect(
        metadata.common.lyrics?.length,
      ).toBeGreaterThan(0)
      expect(metadata.common.picture?.[0].data).toEqual(
        new Uint8Array(imageBytes),
      )
      expect(await decodeAudioMd5(filePath)).toBe(audioHash)
      expect(
        await getTagRemovalFields({
          filePath,
          fieldsToRemove,
        }),
      ).toEqual([])
    },
  )

  test.skipIf(isFfmpegMissing)(
    `clears all old fields and pictures in ${format} before writing replacement tags`,
    async () => {
      const filePath = await seedFile({
        format,
        suffix: "all",
      })
      const audioHash = await decodeAudioMd5(filePath)
      const options = {
        filePath,
        isAllTagsCleared: true,
        isEmbeddedPicturesCleared: true,
        tags: { title: "Replacement title" },
      }
      const before = await readFile(filePath)
      await writeAudioTags({ ...options, isDryRun: true })
      expect(await readFile(filePath)).toEqual(before)
      expect(await getTagRemovalFields(options)).toContain(
        "embeddedPictures",
      )
      await writeAudioTags(options)
      const metadata = await parseFile(filePath)
      expect(metadata.common.title).toBe(
        "Replacement title",
      )
      expect(metadata.common.artist).toBeUndefined()
      expect(metadata.common.acoustid_id).toBeUndefined()
      expect(metadata.common.lyrics).toBeUndefined()
      expect(metadata.common.picture).toBeUndefined()
      expect(
        Object.values(metadata.native)
          .flat()
          .some(
            (entry) => entry.id === barcodeField(format),
          ),
      ).toBe(false)
      expect(await decodeAudioMd5(filePath)).toBe(audioHash)
      expect(await getTagRemovalFields(options)).toEqual([])
    },
  )

  test.skipIf(isFfmpegMissing)(
    `clearing tags preserves pictures by default in ${format}`,
    async () => {
      const filePath = await seedFile({
        format,
        suffix: "keep-art",
      })
      await writeAudioTags({
        filePath,
        isAllTagsCleared: true,
        tags: {},
      })
      const { info, tags } = await readAudioTags(filePath)
      expect(info.hasEmbeddedCoverArt).toBe(true)
      expect(tags.title).toBeUndefined()
      expect(
        (await parseFile(filePath)).common.picture?.[0]
          .data,
      ).toEqual(new Uint8Array(imageBytes))
    },
  )
})

test("rejects ambiguous all-and-list removal and picture aliases in the field list", () => {
  expect(() =>
    validateTagRemovalOptions({
      isAllTagsCleared: true,
      fieldsToRemove: ["BARCODE"],
    }),
  ).toThrow("Choose all tag fields")
  ;[
    "APIC",
    "METADATA_BLOCK_PICTURE",
    "covr",
    "Cover Art (Front)",
  ].forEach((field) => {
    expect(() =>
      validateTagRemovalOptions({
        fieldsToRemove: [field],
      }),
    ).toThrow("remove pictures")
  })
})

test.skipIf(isFfmpegMissing)(
  "clearing removes stale secondary ID3 fields and pictures on a FLAC without changing its audio",
  async () => {
    const filePath = await seedFile({
      format: "flac",
      suffix: "secondary",
    })
    const audioFile = File.createFromPath(filePath)
    try {
      const id3Tag = audioFile.getTag(TagTypes.Id3v2, true)
      id3Tag.title = "Stale secondary title"
      id3Tag.pictures = audioFile.tag.pictures
      audioFile.save()
    } finally {
      audioFile.dispose()
    }
    const audioHash = await decodeAudioMd5(filePath)
    const options = {
      filePath,
      isAllTagsCleared: true,
      isEmbeddedPicturesCleared: true,
      tags: { title: "Keep title" },
    }
    expect(await getTagRemovalFields(options)).toContain(
      "native:TIT2",
    )
    await writeAudioTags(options)
    const readBack = File.createFromPath(filePath)
    try {
      expect(
        readBack.getTag(TagTypes.Id3v2, false)?.title,
      ).toBeFalsy()
      expect(readBack.tag.pictures).toEqual([])
    } finally {
      readBack.dispose()
    }
    expect((await readAudioTags(filePath)).tags.title).toBe(
      "Keep title",
    )
    expect(await decodeAudioMd5(filePath)).toBe(audioHash)
  },
)

formats.forEach((format) => {
  test.skipIf(isFfmpegMissing)(
    `a repeated clear-and-replace is a no-op for structured and numeric tags in ${format}`,
    async () => {
      const filePath = await seedFile({
        format,
        suffix: "no-op",
      })
      const options = {
        filePath,
        isAllTagsCleared: true,
        tags: {
          title: "Replacement",
          comment: "Reviewed comment",
          trackNumber: 3,
          totalTracks: 12,
          discNumber: 1,
          totalDiscs: 2,
          isCompilation: true,
          musicBrainzAlbumArtistId: ["one", "two"],
          genres: ["Ambient", "Electronic"],
        },
      }
      await writeAudioTags(options)
      expect(await getTagRemovalFields(options)).toEqual([])
    },
  )
})

test.skipIf(isFfmpegMissing)(
  "removes native ID3v2.2 frames and user-text fields by their original identifiers",
  async () => {
    const filePath = await seedFile({
      format: "mp3",
      suffix: "id3v22",
    })
    const audioFile = File.createFromPath(filePath)
    try {
      const tag = audioFile.getTag(
        TagTypes.Id3v2,
        false,
      ) as Id3v2Tag
      tag.version = 2
      audioFile.save()
    } finally {
      audioFile.dispose()
    }
    const originalMetadata = await parseFile(filePath)
    expect(
      originalMetadata.native["ID3v2.2"].some(
        (entry) => entry.id === "TT2",
      ),
    ).toBe(true)
    expect(
      originalMetadata.native["ID3v2.2"].map(
        (entry) => entry.id,
      ),
    ).toContain("TXX")
    const options = {
      filePath,
      fieldsToRemove: ["TT2", "TXX"],
      tags: {},
    }
    expect(await getTagRemovalFields(options)).toContain(
      "native:TT2",
    )
    await writeAudioTags(options)
    const metadata = await parseFile(filePath)
    expect(metadata.common.title).toBeUndefined()
    expect(
      Object.values(metadata.native)
        .flat()
        .some((entry) => entry.id.endsWith(":BARCODE")),
    ).toBe(false)
    expect(metadata.common.artist).toBe("Keep artist")
  },
)

formats.forEach((format) => {
  test.skipIf(isFfmpegMissing)(
    `picture-only clearing leaves ordinary and custom fields intact in ${format}`,
    async () => {
      const filePath = await seedFile({
        format,
        suffix: "picture-only",
      })
      const audioHash = await decodeAudioMd5(filePath)
      const options = {
        filePath,
        isEmbeddedPicturesCleared: true,
        tags: {},
      }
      expect(await getTagRemovalFields(options)).toEqual([
        "embeddedPictures",
      ])
      await writeAudioTags(options)
      const metadata = await parseFile(filePath)
      expect(metadata.common.picture).toBeUndefined()
      expect(metadata.common.title).toBe("Keep title")
      expect(
        Object.values(metadata.native)
          .flat()
          .some(
            (entry) => entry.id === barcodeField(format),
          ),
      ).toBe(true)
      expect(await decodeAudioMd5(filePath)).toBe(audioHash)
      expect(await getTagRemovalFields(options)).toEqual([])
    },
  )
})

const pairedCounterCases = [
  { tags: { trackNumber: 3 }, label: "track-number" },
  { tags: { totalTracks: 12 }, label: "track-total" },
  { tags: { discNumber: 1 }, label: "disc-number" },
  { tags: { totalDiscs: 2 }, label: "disc-total" },
]

;(["mp3", "m4a"] as const).forEach((format) => {
  pairedCounterCases.forEach(({ tags, label }) => {
    test.skipIf(isFfmpegMissing)(
      `clear-and-replace with only ${label} is a no-op on repetition in ${format}`,
      async () => {
        const filePath = await seedFile({
          format,
          suffix: label,
        })
        const options = {
          filePath,
          isAllTagsCleared: true,
          tags,
        }
        await writeAudioTags(options)
        expect(
          (await readAudioTags(filePath)).tags,
        ).toMatchObject(tags)
        expect(await getTagRemovalFields(options)).toEqual(
          [],
        )
      },
    )
  })
})

const completeTags: AudioTags = {
  title: "Complete title",
  artist: "Credited performer",
  albumArtist: "Credited album artist",
  album: "Complete album",
  trackNumber: 3,
  totalTracks: 12,
  discNumber: 1,
  totalDiscs: 2,
  date: "2019-05-17",
  genres: ["Ambient", "Electronic"],
  composer: "Credited composer",
  comment: "Reviewed comment",
  isCompilation: true,
  musicBrainzReleaseId:
    "11111111-1111-4111-8111-111111111111",
  musicBrainzRecordingId:
    "22222222-2222-4222-8222-222222222222",
  musicBrainzReleaseGroupId:
    "33333333-3333-4333-8333-333333333333",
  musicBrainzArtistId: [
    "44444444-4444-4444-8444-444444444444",
    "55555555-5555-4555-8555-555555555555",
  ],
  musicBrainzAlbumArtistId: [
    "44444444-4444-4444-8444-444444444444",
    "55555555-5555-4555-8555-555555555555",
  ],
  acoustIdId: "66666666-6666-4666-8666-666666666666",
  acoustIdFingerprint: "AQADtEmSREkSJUmSJEmSJEmSJEmSJEmS",
}

formats.forEach((format) => {
  test.skipIf(isFfmpegMissing)(
    `reapplying every canonical tag after clearing is a no-op in ${format}`,
    async () => {
      const filePath = await seedFile({
        format,
        suffix: "complete-tags",
      })
      const options = {
        filePath,
        isAllTagsCleared: true,
        tags: completeTags,
      }
      await writeAudioTags(options)
      expect((await readAudioTags(filePath)).tags).toEqual(
        completeTags,
      )
      expect(await getTagRemovalFields(options)).toEqual([])
    },
  )
})

test.skipIf(isFfmpegMissing)(
  "UFIDs with another owner or a different recording ID still require removal",
  async () => {
    const filePath = await seedFile({
      format: "mp3",
      suffix: "foreign-ufid",
    })
    const recordingId =
      "22222222-2222-4222-8222-222222222222"
    const options = {
      filePath,
      isAllTagsCleared: true,
      tags: { musicBrainzRecordingId: recordingId },
    }
    await writeAudioTags(options)
    const audioFile = File.createFromPath(filePath)
    try {
      const tag = audioFile.getTag(
        TagTypes.Id3v2,
        false,
      ) as Id3v2Tag
      tag.addFrame(
        Id3v2UniqueFileIdentifierFrame.fromData(
          "https://example.test/identifiers",
          ByteVector.fromString(
            recordingId,
            StringType.UTF8,
          ),
        ),
      )
      audioFile.save()
    } finally {
      audioFile.dispose()
    }
    expect(await getTagRemovalFields(options)).toEqual([
      "native:UFID",
    ])
    await writeAudioTags(options)
    expect(await getTagRemovalFields(options)).toEqual([])
    const changedOptions = {
      ...options,
      tags: {
        musicBrainzRecordingId:
          "77777777-7777-4777-8777-777777777777",
      },
    }
    expect(
      await getTagRemovalFields(changedOptions),
    ).toEqual(["native:UFID"])
    await writeAudioTags(changedOptions)
    expect(
      (await readAudioTags(filePath)).tags
        .musicBrainzRecordingId,
    ).toBe(changedOptions.tags.musicBrainzRecordingId)
    expect(
      await getTagRemovalFields(changedOptions),
    ).toEqual([])
  },
)

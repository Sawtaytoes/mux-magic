import { crc32 } from "node:zlib"
import { vol } from "memfs"
import { describe, expect, test } from "vitest"
import {
  inspectMatroskaTrackHeaders,
  readMatroskaTracks,
  readMatroskaVideoGeometry,
  rewriteMatroskaSubtitleHeaders,
} from "./matroskaSubtitleHeaders.js"

const element = ({
  identifier,
  bytes,
}: {
  identifier: string
  bytes: Buffer
}) =>
  Buffer.concat([
    Buffer.from(identifier, "hex"),
    bytes.length < 127
      ? Buffer.from([0x80 + bytes.length])
      : Buffer.from([
          0x40 + (bytes.length >> 8),
          bytes.length & 0xff,
        ]),
    bytes,
  ])
const checksum = (buffer: Buffer) =>
  ((value) =>
    element({
      identifier: "bf",
      bytes: Buffer.from([
        value & 0xff,
        (value >>> 8) & 0xff,
        (value >>> 16) & 0xff,
        value >>> 24,
      ]),
    }))(crc32(buffer))
const master = ({
  identifier,
  bytes,
  hasChecksum,
}: {
  identifier: string
  bytes: Buffer
  hasChecksum: boolean
}) =>
  element({
    identifier,
    bytes: hasChecksum
      ? Buffer.concat([checksum(bytes), bytes])
      : bytes,
  })
const track = ({
  codec = "S_TEXT/ASS",
  header = "old-header",
  hasChecksum = false,
}: {
  codec?: string
  header?: string
  hasChecksum?: boolean
} = {}) =>
  master({
    identifier: "ae",
    hasChecksum,
    bytes: Buffer.concat([
      element({
        identifier: "d7",
        bytes: Buffer.from([3]),
      }),
      element({
        identifier: "83",
        bytes: Buffer.from([0x11]),
      }),
      element({
        identifier: "86",
        bytes: Buffer.from(codec),
      }),
      element({
        identifier: "63a2",
        bytes: Buffer.from(header),
      }),
    ]),
  })
const tracks = ({
  bytes,
  hasChecksum = false,
}: {
  bytes: Buffer
  hasChecksum?: boolean
}) => master({ identifier: "1654ae6b", bytes, hasChecksum })

describe("metadata-only ASS edits", () => {
  test("preserves the complete element for an identity transform, including both CRCs", () => {
    const original = tracks({
      bytes: track({ hasChecksum: true }),
      hasChecksum: true,
    })
    expect(
      rewriteMatroskaSubtitleHeaders({
        buffer: original,
        transform: (header) => header,
      }).equals(original),
    ).toBe(true)
  })
  test("updates nested checksums and keeps byte capacity constant", () => {
    const original = tracks({
      bytes: track({ hasChecksum: true }),
      hasChecksum: true,
    })
    const modified = rewriteMatroskaSubtitleHeaders({
      buffer: original,
      transform: () => "new",
    })
    expect(modified.length).toBe(original.length)
    expect(
      modified.includes(Buffer.from("new       ")),
    ).toBe(true)
    expect(
      rewriteMatroskaSubtitleHeaders({
        buffer: modified,
        transform: (header) => header,
      }).equals(modified),
    ).toBe(true)
  })
  test("leaves PGS tracks unchanged even when the ASS header changes", () => {
    const imageTrack = track({
      codec: "S_HDMV/PGS",
      header: "image-metadata",
    })
    const original = tracks({
      bytes: Buffer.concat([track(), imageTrack]),
    })
    const modified = rewriteMatroskaSubtitleHeaders({
      buffer: original,
      transform: () => "new",
    })
    expect(
      modified
        .subarray(-imageTrack.length)
        .equals(imageTrack),
    ).toBe(true)
  })
  test("refuses a header that would move packet offsets", () => {
    const original = tracks({ bytes: track() })
    expect(() =>
      rewriteMatroskaSubtitleHeaders({
        buffer: original,
        transform: () =>
          "a header larger than the original capacity",
      }),
    ).toThrow(/existing capacity/)
    expect(
      original.includes(Buffer.from("old-header")),
    ).toBe(true)
  })
  test("rejects corrupt source CRCs instead of repairing unrelated corruption", () => {
    const original = tracks({
      bytes: track(),
      hasChecksum: true,
    })
    const corrupted = Buffer.from(original)
    corrupted[corrupted.length - 1] ^= 1
    expect(() =>
      rewriteMatroskaSubtitleHeaders({
        buffer: corrupted,
        transform: () => "new",
      }),
    ).toThrow(/CRC-32 does not match/)
  })
  test("rejects truncation and unknown-length children", () => {
    const original = tracks({ bytes: track() })
    expect(() =>
      rewriteMatroskaSubtitleHeaders({
        buffer: original.subarray(0, -1),
        transform: (header) => header,
      }),
    ).toThrow()
    expect(() =>
      rewriteMatroskaSubtitleHeaders({
        buffer: Buffer.from("1654ae6b81ff", "hex"),
        transform: (header) => header,
      }),
    ).toThrow()
  })
})

test("the header inventory preserves integer identifiers and does not confuse them with codec data", () => {
  const original = tracks({ bytes: track() })
  expect(
    inspectMatroskaTrackHeaders(original),
  ).toMatchObject([
    {
      number: "3",
      type: "17",
      codecId: "S_TEXT/ASS",
      assHeader: "old-header",
    },
  ])
})

test("header capacity is measured in UTF-8 bytes", () => {
  const original = tracks({
    bytes: track({
      header: "room for unicode and padding",
    }),
  })
  const modified = rewriteMatroskaSubtitleHeaders({
    buffer: original,
    transform: () => "字幕",
  })
  expect(modified.length).toBe(original.length)
  expect(
    inspectMatroskaTrackHeaders(
      modified,
    )[0].assHeader?.trim(),
  ).toBe("字幕")
})

const seekFixture = (isTargetValid: boolean) => {
  const media = Buffer.concat(
    Array.from({ length: 300 }, () =>
      element({
        identifier: "1f43b675",
        bytes: Buffer.from("media"),
      }),
    ),
  )
  const seekHead = (position: number) =>
    element({
      identifier: "114d9b74",
      bytes: element({
        identifier: "4dbb",
        bytes: Buffer.concat([
          element({
            identifier: "53ab",
            bytes: Buffer.from("1654ae6b", "hex"),
          }),
          element({
            identifier: "53ac",
            bytes: Buffer.from([
              position >> 8,
              position & 0xff,
            ]),
          }),
        ]),
      }),
    })
  const expected = tracks({ bytes: track() })
  const segment = Buffer.concat([
    seekHead(
      isTargetValid
        ? seekHead(0).length + media.length
        : 0xffff,
    ),
    media,
    expected,
  ])
  return {
    file: Buffer.concat([
      element({
        identifier: "1a45dfa3",
        bytes: Buffer.alloc(0),
      }),
      element({ identifier: "18538067", bytes: segment }),
    ]),
    expected,
  }
}

test("uses SeekHead to reach track metadata relocated after many media clusters", async () => {
  const { file, expected } = seekFixture(true)
  vol.fromJSON({ "/relocated.mkv": file })
  const result = await readMatroskaTracks("/relocated.mkv")
  expect(result.buffer.equals(expected)).toBe(true)
  expect(
    file
      .subarray(
        result.position,
        result.position + expected.length,
      )
      .equals(expected),
  ).toBe(true)
})

test("refuses an out-of-file Tracks seek target", async () => {
  vol.fromJSON({
    "/invalid-seek.mkv": seekFixture(false).file,
  })
  await expect(
    readMatroskaTracks("/invalid-seek.mkv"),
  ).rejects.toThrow(/invalid Tracks seek target/)
})

test("fits expanded ASS format separators without changing values or source credits", () => {
  const header =
    "[Script Info]\nFormat: Translator One, Translator Two\n[V4+ Styles]\nFormat: Name,Fontname,MarginV\nStyle: Default,Example Sans,50\n[Events]\nFormat: Layer,Start,End,Text\n[Aegisub Project Garbage]\nFormat: Source One, Source Two\n"
  const original = tracks({
    bytes: track({ header, hasChecksum: true }),
    hasChecksum: true,
  })
  const modified = rewriteMatroskaSubtitleHeaders({
    buffer: original,
    transform: (text) =>
      text
        .replace(
          "Name,Fontname,MarginV",
          "Name, Fontname, MarginV",
        )
        .replace(
          "Layer,Start,End,Text",
          "Layer, Start, End, Text",
        )
        .replace("Example Sans,50", "Example Sans,90"),
  })
  expect(modified.length).toBe(original.length)
  expect(
    modified.includes(
      Buffer.from("Format: Name,Fontname,MarginV"),
    ),
  ).toBe(true)
  expect(
    modified.includes(
      Buffer.from("Style: Default,Example Sans,90"),
    ),
  ).toBe(true)
  expect(
    modified.includes(
      Buffer.from("Format: Translator One, Translator Two"),
    ),
  ).toBe(true)
  expect(
    modified.includes(
      Buffer.from("Format: Source One, Source Two"),
    ),
  ).toBe(true)
  expect(
    rewriteMatroskaSubtitleHeaders({
      buffer: modified,
      transform: (text) => text,
    }).equals(modified),
  ).toBe(true)
})

test("preserves format spacing when the transformed header already fits", () => {
  const header =
    "[V4+ Styles]\nFormat: Name, Fontname, MarginV\nStyle: Default,Example Sans,50\n"
  const original = tracks({
    bytes: track({ header: `${header}          ` }),
  })
  const modified = rewriteMatroskaSubtitleHeaders({
    buffer: original,
    transform: () => header.replace("Sans,50", "Sans,90"),
  })
  expect(
    modified.includes(
      Buffer.from("Format: Name, Fontname, MarginV"),
    ),
  ).toBe(true)
})

test("still refuses a genuine overflow after optional format compaction", () => {
  const header =
    "[V4+ Styles]\nFormat: Name,Fontname\nStyle: Default,Example Sans\n"
  const original = tracks({ bytes: track({ header }) })
  expect(() =>
    rewriteMatroskaSubtitleHeaders({
      buffer: original,
      transform: () =>
        header
          .replace("Name,Fontname", "Name, Fontname")
          .replace(
            "Example Sans",
            "A much longer font family that cannot fit",
          ),
    }),
  ).toThrow("exceeds its existing capacity")
})

const unsignedElement = ({
  identifier,
  value,
}: {
  identifier: string
  value: number
}) =>
  element({
    identifier,
    bytes: Buffer.from([value >> 8, value & 0xff]),
  })
const videoTrack = (
  video: ReadonlyArray<{
    identifier: string
    value: number
  }>,
) =>
  element({
    identifier: "ae",
    bytes: Buffer.concat([
      element({
        identifier: "83",
        bytes: Buffer.from([1]),
      }),
      element({
        identifier: "e0",
        bytes: Buffer.concat(video.map(unsignedElement)),
      }),
    ]),
  })
const storedDvdSize = [
  { identifier: "b0", value: 720 },
  { identifier: "ba", value: 480 },
]

describe(readMatroskaVideoGeometry.name, () => {
  const readGeometry = (
    video: Parameters<typeof videoTrack>[0],
  ) =>
    readMatroskaVideoGeometry(
      tracks({
        bytes: Buffer.concat([track(), videoTrack(video)]),
      }),
    )

  test("reads a display size in pixels from the video track", () => {
    expect(
      readGeometry(
        storedDvdSize.concat([
          { identifier: "54b0", value: 853 },
          { identifier: "54ba", value: 480 },
        ]),
      ),
    ).toEqual({
      displayAspectRatio: 853 / 480,
      storageHeight: 480,
      storageWidth: 720,
    })
  })

  test("reads a display size that is an aspect ratio, not pixels", () => {
    expect(
      readGeometry(
        storedDvdSize.concat([
          { identifier: "54b0", value: 16 },
          { identifier: "54ba", value: 9 },
          { identifier: "54b2", value: 3 },
        ]),
      ),
    ).toEqual({
      displayAspectRatio: 16 / 9,
      storageHeight: 480,
      storageWidth: 720,
    })
  })

  test("removes the crop from the stored size and defaults the display size to the result", () => {
    expect(
      readGeometry(
        storedDvdSize.concat([
          { identifier: "54cc", value: 8 },
          { identifier: "54dd", value: 8 },
          { identifier: "54bb", value: 2 },
          { identifier: "54aa", value: 4 },
        ]),
      ),
    ).toEqual({
      displayAspectRatio: 704 / 474,
      storageHeight: 474,
      storageWidth: 704,
    })
  })

  test.each([
    {
      name: "an unknown display unit",
      video: storedDvdSize.concat([
        { identifier: "54b0", value: 16 },
        { identifier: "54ba", value: 9 },
        { identifier: "54b2", value: 4 },
      ]),
    },
    {
      name: "an aspect-ratio unit with no display size",
      video: storedDvdSize.concat([
        { identifier: "54b2", value: 3 },
      ]),
    },
    { name: "no stored size", video: [] },
  ])("returns undefined for $name", ({ video }) => {
    expect(readGeometry(video)).toBe(undefined)
  })

  test("returns undefined when there is no video track", () => {
    expect(
      readMatroskaVideoGeometry(tracks({ bytes: track() })),
    ).toBe(undefined)
  })
})

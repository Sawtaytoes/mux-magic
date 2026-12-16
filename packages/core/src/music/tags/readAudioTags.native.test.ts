import { vol } from "memfs"
import { parseFile } from "music-metadata"
import { expect, test, vi } from "vitest"
import { readAudioTags } from "./readAudioTags.js"

vi.mock("music-metadata", () => ({ parseFile: vi.fn() }))

test("native fallbacks retain every artist ID and the existing scalar release ID", async () => {
  vol.fromJSON({ "/music/native.flac": "fixture" })
  vi.mocked(parseFile).mockResolvedValue({
    format: { tagTypes: [], trackInfo: [] },
    common: {
      track: { no: null, of: null },
      disk: { no: null, of: null },
      movementIndex: { no: null, of: null },
    },
    quality: { warnings: [] },
    native: {
      vorbis: [
        { id: "MUSICBRAINZ_ARTISTID", value: "one" },
        { id: "MUSICBRAINZ_ARTISTID", value: "two" },
        { id: "MUSICBRAINZ_ALBUMARTISTID", value: "one" },
        { id: "MUSICBRAINZ_ALBUMARTISTID", value: "two" },
        { id: "MUSICBRAINZ_ALBUMID", value: "release" },
      ],
    },
  })
  const { tags } = await readAudioTags("/music/native.flac")
  expect(tags.musicBrainzArtistId).toEqual(["one", "two"])
  expect(tags.musicBrainzAlbumArtistId).toEqual([
    "one",
    "two",
  ])
  expect(tags.musicBrainzReleaseId).toBe("release")
})

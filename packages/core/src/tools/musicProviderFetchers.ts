import { createCachedFetch } from "../provider-cache/cachedFetch.js"
import type { ProviderCacheProvider } from "../provider-cache/providerCache.js"
import { ACOUSTID_MINIMUM_REQUEST_INTERVAL_MILLISECONDS } from "./acoustIdApi.js"
import { ITUNES_MINIMUM_REQUEST_INTERVAL_MILLISECONDS } from "./itunesArtwork.js"
import {
  type CachedFetch,
  MUSICBRAINZ_FETCH_TIMEOUT_MILLISECONDS,
  MUSICBRAINZ_MINIMUM_REQUEST_INTERVAL_MILLISECONDS,
  requireMusicBrainzUserAgent,
} from "./musicBrainzApi.js"
import {
  getSharedProviderCache,
  registerProviderCacheResetHandler,
} from "./sharedProviderCache.js"

// The Cover Art Archive is a redirector in front of the Internet Archive and
// asks for no particular rate. MusicBrainz allows one request per second and
// enforces it by blocking the address, so it keeps its own interval.
const COVER_ART_MINIMUM_REQUEST_INTERVAL_MILLISECONDS = 200

const fetcherCache = new Map<string, CachedFetch>()

registerProviderCacheResetHandler(() => {
  fetcherCache.clear()
})

// Built once per provider and reused. Building it per request would create a
// new rate limiter every time, which defeats the interval entirely.
const getFetcher = ({
  minimumRequestIntervalMilliseconds,
  provider,
  timeoutMilliseconds,
}: {
  minimumRequestIntervalMilliseconds: number
  provider: ProviderCacheProvider
  timeoutMilliseconds?: number
}) =>
  fetcherCache.get(provider) ??
  (fetcherCache
    .set(
      provider,
      createCachedFetch({
        cache: getSharedProviderCache(),
        minimumRequestIntervalMilliseconds,
        provider,
        timeoutMilliseconds,
        userAgent: requireMusicBrainzUserAgent(),
      }),
    )
    .get(provider) as CachedFetch)

const buildFetcher =
  (options: {
    minimumRequestIntervalMilliseconds: number
    provider: ProviderCacheProvider
    timeoutMilliseconds?: number
  }): CachedFetch =>
  (url, init) =>
    getFetcher(options)(url, init)

export const musicBrainzCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds:
    MUSICBRAINZ_MINIMUM_REQUEST_INTERVAL_MILLISECONDS,
  provider: "musicBrainz",
  timeoutMilliseconds:
    MUSICBRAINZ_FETCH_TIMEOUT_MILLISECONDS,
})

export const acoustIdCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds:
    ACOUSTID_MINIMUM_REQUEST_INTERVAL_MILLISECONDS,
  provider: "acoustId",
})

// VGMdb's own freedb emulator. It sets no rate limit anywhere, so this
// is a politeness number rather than a published one — one album is two
// requests, and a library pass should not read like a flood.
export const vgmdbCddbCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 500,
  provider: "vgmdbCddb",
})

// General freedb, the fourth fallback. Its own limiter, so a freedb pass
// cannot eat VGMdb's interval or the other way round.
export const freedbCddbCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 500,
  provider: "freedbCddb",
})

// Discogs allows 25 requests per minute to an anonymous client and 60 to one
// with a personal access token. Search and release reads now need the token
// (see discogsApi.ts), but this keeps the lower limit, so the full release
// fetches and the searches that share this limiter stay below either one.
export const discogsCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 2_500,
  provider: "discogs",
})

export const coverArtCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds:
    COVER_ART_MINIMUM_REQUEST_INTERVAL_MILLISECONDS,
  provider: "coverArtArchive",
})

// Apple publishes no rate limit and throttles the search endpoint at roughly
// 20 calls a minute, so this is a politeness number rather than a published
// one. Its own limiter, so an artwork pass cannot eat the Cover Art
// Archive's interval or the other way round.
export const itunesCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds:
    ITUNES_MINIMUM_REQUEST_INTERVAL_MILLISECONDS,
  provider: "itunes",
})

// Bandcamp publishes no API and no rate limit, so this is a politeness
// number rather than a published one: at least three seconds between the
// artist pages one lookup reads. Its own limiter, and the same descriptive
// User-Agent every provider here sends — never a browser's.
//
// ⚠️ The number is written here, NOT imported from bandcampArtwork.ts. This
// module is in the server bundle; importing the parser would pull JSDOM in
// with it, and css-tree's own `import { createRequire }` then collides with
// the bundle banner's, so the server fails to start (SyntaxError).
export const bandcampCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 3_000,
  provider: "bandcamp",
})

// VGMdb's web pages, read for cover art. Its own limiter, separate from the
// freedb emulator's, so an artwork search cannot eat a disc lookup's
// interval. VGMdb publishes no rate limit; this is a politeness number.
// Written here rather than imported from vgmdbArtwork.ts, for the same
// server-bundle reason as Bandcamp's above.
export const vgmdbCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 3_000,
  provider: "vgmdb",
})

// Newgrounds' audio search and listen pages, read for track art. Newgrounds
// publishes no rate limit; this is a politeness number.
//
// ⚠️ The number is written here, not imported from newgroundsArtwork.ts.
// That module loads JSDOM, and pulling JSDOM into this file's import graph
// puts it in the server bundle, which then fails to start.
export const newgroundsCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 3_000,
  provider: "newgrounds",
})

// SoundCloud's public oEmbed endpoint publishes no rate limit, and we read
// it without a registered client, so it gets the slow end of the politeness
// range: at least two seconds between requests. A per-song pass over an
// album must not read like a flood to a host we have no agreement with. It
// sends the same honest application user agent as every fetcher here, never
// a browser's. The number is written here rather than imported, for the
// server-bundle reason given on the Bandcamp fetcher above.
export const soundCloudCachedFetch = buildFetcher({
  minimumRequestIntervalMilliseconds: 2_000,
  provider: "soundCloud",
})

// Re-exported so the existing import path keeps working; the holder and
// the close itself now live in sharedProviderCache.ts, which the
// DVDCompare fetcher shares.
export { closeSharedProviderCache } from "./sharedProviderCache.js"

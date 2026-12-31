import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { test } from "node:test"

const require = createRequire(
  new URL("../package.json", import.meta.url),
)
const braces = require("braces")
const CachePolicy = require("http-cache-semantics")
const request = {
  url: "https://example.invalid/resource",
  headers: {},
}
const staleRequest = {
  ...request,
  headers: { "cache-control": "max-stale=100000" },
}

test("nested braces and parentheses are rejected before recursive walkers", () => {
  ;[
    ["{", "}"],
    ["(", ")"],
  ].forEach(([open, close]) => {
    const attack = `${open.repeat(4000)}a${close.repeat(4000)}`
    ;[
      braces,
      braces.parse,
      braces.compile,
      braces.expand,
      braces.stringify,
    ].forEach((operation) => {
      assert.throws(() => operation(attack), {
        name: "SyntaxError",
        message:
          "Input nesting depth exceeds maximum (100)",
      })
    })
  })
})

test("normal globs and literal braces retain their behavior", () => {
  assert.deepEqual(braces.expand("src/{a,b}.{js,ts}"), [
    "src/a.js",
    "src/a.ts",
    "src/b.js",
    "src/b.ts",
  ])
  assert.doesNotThrow(() =>
    braces.compile(`${"{".repeat(100)}a${"}".repeat(100)}`),
  )
  assert.doesNotThrow(() =>
    braces.compile("\\{".repeat(1000)),
  )
})

;[
  {
    "cache-control": "max-age=3600",
    "set-cookie": "session=fixture",
  },
  { "cache-control": "max-age=1, proxy-revalidate" },
  { "cache-control": "no-cache" },
].forEach((headers) => {
  test(`max-stale cannot bypass cache restrictions: ${JSON.stringify(headers)}`, () => {
    const policy = new CachePolicy(request, {
      status: 200,
      headers,
    })
    const now = policy.now()
    policy.now = () => now + 7200000
    assert.equal(
      policy.satisfiesWithoutRevalidation(staleRequest),
      false,
    )
  })
})

test("ordinary expired cache entries still support max-stale", () => {
  const policy = new CachePolicy(request, {
    status: 200,
    headers: { "cache-control": "max-age=1" },
  })
  const now = policy.now()
  policy.now = () => now + 2000
  assert.equal(
    policy.satisfiesWithoutRevalidation(staleRequest),
    true,
  )
})

test("tagging library retains CommonJS UUID generation with the security override", () => {
  const taggingRequire = createRequire(
    require.resolve("node-taglib-sharp"),
  )
  const uuid = taggingRequire("uuid")
  assert.equal(uuid.validate(uuid.v4()), true)
  assert.throws(
    () =>
      uuid.v5("fixture", uuid.v5.DNS, new Uint8Array(1)),
    RangeError,
  )
  assert.equal(
    typeof require("node-taglib-sharp").File,
    "function",
  )
})

test("cheerio selectors work with domutils 4, css-what 8, and parse5 8 overrides", async () => {
  const coreRequire = createRequire(
    new URL(
      "../packages/core/package.json",
      import.meta.url,
    ),
  )
  const cheerio = coreRequire("cheerio")
  const domutils = createRequire(
    coreRequire.resolve("cheerio"),
  )("domutils")
  assert.equal(typeof domutils.isTag, "function")
  assert.equal(typeof domutils.hasChildren, "function")

  const $ = cheerio.load(
    '<div class="post"><p id="first">Alpha <b>Beta</b></p><a href="https://example.invalid">Link</a></div>',
  )
  assert.equal($("div.post > p#first").text(), "Alpha Beta")
  assert.equal($("p:has(b)").length, 1)
  assert.equal(
    $("a[href]").attr("href"),
    "https://example.invalid",
  )

  const malScraperRequire = createRequire(
    coreRequire.resolve("mal-scraper"),
  )
  const axios = malScraperRequire("axios")
  const malScraper = coreRequire("mal-scraper")
  const originalGet = axios.get
  axios.get = async (_url, config) => ({
    data:
      (config?.params?.offset ?? 0) > 0
        ? "<table></table>"
        : '<table><tr class="episode-list-data"><td class="episode-number">1</td><td class="episode-title"><a href="/ep/1">Pilot</a><span class="di-ib">Pilot Alt</span></td><td class="episode-aired">Jan 1, 2026</td><td class="episode-forum"><a href="/forum/1">Forum</a></td></tr></table>',
  })
  try {
    const episodes = await malScraper.getEpisodesList({
      id: 1,
      name: "Fixture Show",
    })
    assert.equal(episodes.length, 1)
    assert.equal(episodes[0].title, "Pilot")
  } finally {
    axios.get = originalGet
  }
})

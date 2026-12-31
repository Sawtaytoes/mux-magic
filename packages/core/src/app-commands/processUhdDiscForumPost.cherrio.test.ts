import { describe, expect, test } from "vitest"
import { processUhdDiscForumPost } from "./processUhdDiscForumPost.cherrio.js"

describe("processUhdDiscForumPost (cheerio)", () => {
  test("parses section titles and movie entries through cheerio selectors", () => {
    const groups = processUhdDiscForumPost(`
      <span style="font-size:150%;line-height:116%"><strong class="text-strong"><span style="text-decoration:underline"><span style="color:#FF0000">Reference 4K titles:</span></span></strong></span><br>
      2001 (WB)<br>
      X (Capelight) <span style="color:#FF0000">(German import)</span><br>
    `)

    expect(groups).toEqual([
      {
        items: [
          {
            movieName: "2001",
            publisher: "WB",
            reasons: [],
          },
          {
            movieName: "X",
            publisher: "Capelight",
            reasons: ["German import"],
          },
        ],
        title: "Reference 4K titles",
      },
    ])
  })
})

import { describe, expect, test } from "vitest"
import { addAnamorphicLayoutResolution } from "./addAnamorphicLayoutResolution.js"
import {
  parseAssFile,
  serializeAssFile,
} from "./assFileTools.js"

const wideNtscDvd = {
  displayAspectRatio: 853 / 480,
  storageHeight: 480,
  storageWidth: 720,
}

const script = ({
  dialogueScaleX = "100",
  extraScriptInfo = "",
  signsScaleX = "100",
}: {
  dialogueScaleX?: string
  extraScriptInfo?: string
  signsScaleX?: string
} = {}) => `[Script Info]
PlayResX: 853
PlayResY: 480
${extraScriptInfo}
[V4+ Styles]
Format: Name, Fontname, Fontsize, ScaleX, ScaleY
Style: Default,Example Sans,33,${dialogueScaleX},100
Style: Signs,Example Sans,33,${signsScaleX},100
`

const apply = ({
  content,
  videoGeometry,
}: {
  content: string
  videoGeometry?: typeof wideNtscDvd
}) =>
  serializeAssFile(
    addAnamorphicLayoutResolution({
      assFile: parseAssFile(content),
      videoGeometry,
    }),
  )

const unchanged = (content: string) =>
  serializeAssFile(parseAssFile(content))

describe(addAnamorphicLayoutResolution.name, () => {
  test("declares the display shape for an anamorphic video and leaves every style alone", () => {
    const output = apply({
      content: script(),
      videoGeometry: wideNtscDvd,
    })
    expect(output).toContain(
      "PlayResY: 480\nLayoutResX: 853\nLayoutResY: 480\n",
    )
    expect(output).toContain(
      "Style: Default,Example Sans,33,100,100",
    )
  })

  test.each([
    {
      expectedWidth: 640,
      name: "4:3 NTSC, stored wider than it is shown",
      videoGeometry: {
        displayAspectRatio: 4 / 3,
        storageHeight: 480,
        storageWidth: 720,
      },
    },
    {
      expectedWidth: 1024,
      name: "16:9 PAL",
      videoGeometry: {
        displayAspectRatio: 16 / 9,
        storageHeight: 576,
        storageWidth: 720,
      },
    },
    {
      expectedWidth: 768,
      name: "4:3 PAL",
      videoGeometry: {
        displayAspectRatio: 4 / 3,
        storageHeight: 576,
        storageWidth: 720,
      },
    },
  ])("keeps the stored height and sets the display width for $name", ({
    expectedWidth,
    videoGeometry,
  }) => {
    expect(
      apply({ content: script(), videoGeometry }),
    ).toContain(
      `LayoutResX: ${expectedWidth}\nLayoutResY: ${videoGeometry.storageHeight}\n`,
    )
  })

  test.each([
    "84",
    "84.375",
    "87.5",
  ])("leaves a script whose dialogue already compensates with ScaleX %s", (dialogueScaleX) => {
    const content = script({ dialogueScaleX })
    expect(
      apply({ content, videoGeometry: wideNtscDvd }),
    ).toBe(unchanged(content))
  })

  test("reads compensation in the direction of a 4:3 DVD", () => {
    const content = script({ dialogueScaleX: "112.5" })
    expect(
      apply({
        content,
        videoGeometry: {
          displayAspectRatio: 4 / 3,
          storageHeight: 480,
          storageWidth: 720,
        },
      }),
    ).toBe(unchanged(content))
    expect(
      apply({ content, videoGeometry: wideNtscDvd }),
    ).toContain("LayoutResX: 853")
  })

  test("a narrow sign style is not dialogue compensation", () => {
    expect(
      apply({
        content: script({ signsScaleX: "84" }),
        videoGeometry: wideNtscDvd,
      }),
    ).toContain("LayoutResX: 853")
  })

  test("never changes a layout resolution the script already has", () => {
    const content = script({
      extraScriptInfo: "LayoutResX: 720\nLayoutResY: 480\n",
    })
    expect(
      apply({ content, videoGeometry: wideNtscDvd }),
    ).toBe(unchanged(content))
  })

  test.each([
    {
      displayAspectRatio: 1920 / 1080,
      storageHeight: 1080,
      storageWidth: 1920,
    },
    {
      // A cropped encode whose display width was rounded by one pixel.
      displayAspectRatio: 711 / 480,
      storageHeight: 480,
      storageWidth: 710,
    },
  ])("leaves square-pixel video alone: $storageWidth x $storageHeight", (videoGeometry) => {
    expect(
      apply({ content: script(), videoGeometry }),
    ).toBe(unchanged(script()))
  })

  test("changes nothing when the video is unknown", () => {
    expect(apply({ content: script() })).toBe(
      unchanged(script()),
    )
  })
})

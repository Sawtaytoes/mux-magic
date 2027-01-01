import { applyAssRules } from "./applyAssRules.js"
import type { AssFile } from "./assTypes.js"
import { isDefaultIgnoredStyleName } from "./buildDefaultSubtitleModificationRules.js"

// `storageWidth`/`storageHeight` are the stored picture after the container's
// crop. `displayAspectRatio` is the shape the player shows it in.
export type VideoGeometry = {
  displayAspectRatio: number
  storageHeight: number
  storageWidth: number
}

// Containers store whole display pixels, so a square-pixel video can miss an
// exact ratio of 1 by a fraction of a percent.
const SQUARE_PIXEL_TOLERANCE = 0.01

const getPixelAspectRatio = ({
  displayAspectRatio,
  storageHeight,
  storageWidth,
}: VideoGeometry) =>
  (displayAspectRatio * storageHeight) / storageWidth

// A style already undoes the widening when its ScaleX is nearer to
// storage/display than to 100. The band has the same width on both sides, so
// for 720x480 shown at 853x480 (84.4) it holds 84, 84.375 and 87.5, but not 100.
const getIsCompensatedScaleX = ({
  pixelAspectRatio,
  scaleX,
}: {
  pixelAspectRatio: number
  scaleX: number
}) => {
  const compensatingScaleX = 100 / pixelAspectRatio
  return (
    Math.abs(scaleX - compensatingScaleX) <
    Math.abs(100 - compensatingScaleX) / 2
  )
}

const getHasCompensatedDialogueStyle = ({
  assFile,
  pixelAspectRatio,
}: {
  assFile: AssFile
  pixelAspectRatio: number
}) =>
  assFile.sections
    .flatMap((section) =>
      section.sectionType === "formatted"
        ? section.entries.filter(
            ({ entryType }) => entryType === "Style",
          )
        : [],
    )
    .some(
      ({ fields }) =>
        !isDefaultIgnoredStyleName(fields.Name ?? "") &&
        getIsCompensatedScaleX({
          pixelAspectRatio,
          scaleX: Number(fields.ScaleX || "100"),
        }),
    )

const getHasLayoutResolution = (assFile: AssFile) =>
  assFile.sections.some(
    (section) =>
      section.sectionType === "scriptInfo" &&
      section.entries.some(
        (entry) =>
          entry.type === "property" &&
          (entry.key === "LayoutResX" ||
            entry.key === "LayoutResY"),
      ),
  )

// Without LayoutResX/Y, libass takes the layout size from the STORED video
// size and widens every glyph by the pixel aspect ratio. Declaring the display
// shape turns that off, and a player that never widens is unaffected.
//
// The height stays the stored height, so blur and unscaled borders keep their
// size. Run this AFTER every other rule: a user rule can set LayoutRes or a
// compensating ScaleX, and correcting twice would make the text too narrow.
export const addAnamorphicLayoutResolution = ({
  assFile,
  videoGeometry,
}: {
  assFile: AssFile
  videoGeometry: VideoGeometry | undefined
}): AssFile => {
  if (!videoGeometry) {
    return assFile
  }

  const pixelAspectRatio =
    getPixelAspectRatio(videoGeometry)

  if (
    Math.abs(pixelAspectRatio - 1) <
      SQUARE_PIXEL_TOLERANCE ||
    getHasLayoutResolution(assFile) ||
    getHasCompensatedDialogueStyle({
      assFile,
      pixelAspectRatio,
    })
  ) {
    return assFile
  }

  return applyAssRules({
    assFile,
    fileMetadata: {
      filePath: "",
      scriptInfo: {},
      styles: [],
    },
    rules: [
      {
        type: "setScriptInfo",
        key: "LayoutResX",
        value: String(
          Math.round(
            videoGeometry.displayAspectRatio *
              videoGeometry.storageHeight,
          ),
        ),
      },
      {
        type: "setScriptInfo",
        key: "LayoutResY",
        value: String(videoGeometry.storageHeight),
      },
    ],
  })
}

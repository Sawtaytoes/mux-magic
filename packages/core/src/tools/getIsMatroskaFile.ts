import { extname } from "node:path"

// Block addition mappings are a Matroska header element. Other
// containers carry Dolby Vision differently, and mkvinfo and
// `mkvmerge --track-order` output are Matroska-only, so commands branch
// on this.
export const matroskaFileExtensions = new Set([
  ".mk3d",
  ".mka",
  ".mkv",
  ".webm",
])

export const getIsMatroskaFile = (filePath: string) =>
  matroskaFileExtensions.has(
    extname(filePath).toLowerCase(),
  )

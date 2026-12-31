import { Sun } from "lucide-react"

// Light-mode glyph for the colour-scheme switcher. Inherits `currentColor`
// so it takes the switcher button's text colour; sized to match the other
// header-toolbar icons (16px).
export const SunIcon = () => (
  <Sun aria-hidden="true" className="w-4 h-4" />
)

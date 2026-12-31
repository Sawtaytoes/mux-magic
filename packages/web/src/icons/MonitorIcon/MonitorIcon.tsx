import { Monitor } from "lucide-react"

// System-mode glyph for the colour-scheme switcher (follow the OS). Inherits
// `currentColor` so it takes the switcher button's text colour; sized to
// match the other header-toolbar icons (16px).
export const MonitorIcon = () => (
  <Monitor aria-hidden="true" className="w-4 h-4" />
)

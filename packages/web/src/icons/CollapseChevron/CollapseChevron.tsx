import { ChevronDown } from "lucide-react"

interface CollapseChevronProps {
  isCollapsed: boolean
}

export const CollapseChevron = ({
  isCollapsed,
}: CollapseChevronProps) => (
  <ChevronDown
    aria-hidden="true"
    className={`w-3.5 h-3.5 transition-transform ${isCollapsed ? "-rotate-90" : ""}`}
  />
)

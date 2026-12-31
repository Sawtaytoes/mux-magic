import { ChevronsDown } from "lucide-react"

interface DoubleChevronProps {
  isCollapsed: boolean
}

export const DoubleChevron = ({
  isCollapsed,
}: DoubleChevronProps) => (
  <ChevronsDown
    aria-hidden="true"
    className={`w-3.5 h-3.5 transition-transform ${isCollapsed ? "-rotate-90" : ""}`}
  />
)

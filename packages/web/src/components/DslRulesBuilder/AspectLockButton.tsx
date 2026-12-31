import { IconButton } from "@charcuterie/ui"
import { Link2, Unlink2 } from "lucide-react"

type AspectLockButtonProps = {
  isLocked: boolean
  isReadOnly: boolean
  ariaLabel: string
  onToggle: (isNextLocked: boolean) => void
}

export const AspectLockButton = ({
  isLocked,
  isReadOnly,
  ariaLabel,
  onToggle,
}: AspectLockButtonProps) => (
  <IconButton
    label={ariaLabel}
    aria-pressed={isLocked}
    isDisabled={isReadOnly}
    intent={isLocked ? "accent" : "neutral"}
    appearance="ghost"
    size="sm"
    onClick={() => {
      onToggle(!isLocked)
    }}
  >
    {isLocked ? (
      <Link2 aria-hidden="true" className="w-3.5 h-3.5" />
    ) : (
      <Unlink2
        aria-hidden="true"
        className="w-3.5 h-3.5 opacity-60"
      />
    )}
  </IconButton>
)

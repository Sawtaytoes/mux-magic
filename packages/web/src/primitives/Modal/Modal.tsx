import { Modal as CharcuterieModal } from "@charcuterie/ui"
import type { RefObject } from "react"

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  ariaLabel: string
  children: React.ReactNode
  // Composed onto Charcuterie's Modal box (the bordered/rounded/elevated
  // surface) — this is where a caller sets the modal's width, so the
  // content inside must NOT paint its own second surface.
  className?: string
  // The element that takes focus when the modal opens. Without it,
  // Charcuterie's focus manager focuses the first tabbable element,
  // which is the Close button on a modal with a header.
  initialFocus?: RefObject<HTMLElement | null>
}

// Thin wrapper preserving the app's historical Modal prop API
// ({ isOpen, onClose, ariaLabel, children }) while delegating the
// overlay/scrim/focus-trap/scroll-lock/token backdrop to Charcuterie's
// bare Modal. Prop mapping: isOpen -> isVisible, ariaLabel -> aria-label.
export const Modal = ({
  isOpen,
  onClose,
  ariaLabel,
  children,
  className,
  initialFocus,
}: ModalProps) => {
  return (
    <CharcuterieModal
      isVisible={isOpen}
      onClose={onClose}
      aria-label={ariaLabel}
      className={className}
      initialFocus={initialFocus}
    >
      {children}
    </CharcuterieModal>
  )
}

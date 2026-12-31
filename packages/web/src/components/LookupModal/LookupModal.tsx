import { Button, IconButton } from "@charcuterie/ui"
import { useAtom } from "jotai"
import { ArrowLeft, X } from "lucide-react"
import { useEffect, useRef } from "react"
import { lookupModalAtom } from "../../components/LookupModal/lookupModalAtom"
import type {
  LookupState,
  LookupType,
} from "../../components/LookupModal/types"
import { Modal } from "../../primitives/Modal/Modal"
import { LookupReleaseStage } from "../LookupReleaseStage/LookupReleaseStage"
import { LookupSearchStage } from "../LookupSearchStage/LookupSearchStage"
import { LookupVariantStage } from "../LookupVariantStage/LookupVariantStage"
import { ProviderCacheFallbackNotice } from "../ProviderCacheFallbackNotice/ProviderCacheFallbackNotice"

const LOOKUP_TITLES: Record<LookupType, string> = {
  mal: "Look up MAL ID",
  anidb: "Look up AniDB ID",
  tvdb: "Look up TVDB ID",
  tmdb: "Look up TMDB ID",
  dvdcompare: "Look up DVDCompare Film ID",
  musicbrainz: "Look up MusicBrainz Release",
}

// ─── LookupModal ──────────────────────────────────────────────────────────────

export const LookupModal = () => {
  const [state, setState] = useAtom(lookupModalAtom)
  const stateRef = useRef(state)
  stateRef.current = state
  const searchInputRef = useRef<HTMLInputElement>(null)
  const previousStageRef = useRef(state?.stage)

  const update = (patch: Partial<LookupState>) => {
    setState((prev) =>
      prev ? { ...prev, ...patch } : prev,
    )
  }

  const close = () => setState(null)

  // Keyboard: 1-9 select the active option in the current stage. Esc is handled by Modal primitive.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const current = stateRef.current
      if (!current) return
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return
      const digit = parseInt(event.key, 10)
      if (Number.isNaN(digit)) return
      event.preventDefault()
      const index = digit - 1
      const modal = document.getElementById("lookup-modal")
      if (!modal) return
      const buttons = Array.from(
        modal.querySelectorAll<HTMLButtonElement>("button"),
      ).filter(
        (btn) => btn.dataset.optionIndex !== undefined,
      )
      buttons[index]?.click()
    }
    document.addEventListener("keydown", handleKeyDown)
    return () =>
      document.removeEventListener("keydown", handleKeyDown)
  }, [])

  // Focus. When the modal opens, the dialog's `initialFocus` puts the
  // caret in the search input. Focusing it from the search stage on a
  // timer instead raced the dialog's own initial focus (the Close
  // button, its first tabbable element), and the Close button won
  // whenever the browser ran its animation frame after the timer.
  // The dialog focuses only on open, so a Back to the search stage
  // focuses the input here, after the input has mounted.
  const stage = state?.stage
  useEffect(() => {
    const previousStage = previousStageRef.current
    previousStageRef.current = stage
    if (
      stage === "search" &&
      previousStage !== undefined &&
      previousStage !== "search"
    ) {
      searchInputRef.current?.focus()
    }
  }, [stage])

  const title =
    LOOKUP_TITLES[state?.lookupType ?? "mal"] ?? "Lookup"
  const isGoBackPossible =
    state?.stage === "variant" || state?.stage === "release"

  const goBack = () => {
    if (state?.stage === "release") {
      update({ stage: "variant" })
    } else if (state?.stage === "variant") {
      update({ stage: "search", selectedGroup: null })
    }
  }

  return (
    <Modal
      isOpen={Boolean(state)}
      onClose={close}
      ariaLabel={title}
      className="w-full max-w-lg"
      // Only the search stage has the input. A modal that opens on a
      // later stage keeps the default, its first tabbable element.
      initialFocus={
        stage === "search" ? searchInputRef : undefined
      }
    >
      {state && (
        // Layout only — the surface chrome is Charcuterie's Modal box; a
        // second bordered/rounded surface here is what doubled the frame.
        <div
          id="lookup-modal"
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Header */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border-default shrink-0">
            {isGoBackPossible && (
              <Button
                iconStart={
                  <ArrowLeft
                    aria-hidden="true"
                    className="size-3.5"
                  />
                }
                id="lookup-back-btn"
                intent="neutral"
                appearance="outline"
                size="sm"
                onClick={goBack}
                className="me-1"
              >
                Back
              </Button>
            )}
            <h2
              id="lookup-title"
              className="text-sm font-semibold text-content-primary flex-1"
            >
              {title}
            </h2>
            <IconButton
              label="Close"
              title="Close"
              intent="neutral"
              appearance="ghost"
              size="sm"
              onClick={close}
            >
              <X aria-hidden="true" className="size-4" />
            </IconButton>
          </div>

          {/* Body */}
          <div
            id="lookup-body"
            className="flex-1 overflow-y-auto p-4 min-h-0"
          >
            <ProviderCacheFallbackNotice
              className="mb-3"
              context="lookup"
              fallbacks={state.providerCacheFallbacks ?? []}
            />
            {state.stage === "search" && (
              <LookupSearchStage
                state={state}
                onUpdate={update}
                onClose={close}
                searchInputRef={searchInputRef}
              />
            )}
            {state.stage === "variant" && (
              <LookupVariantStage
                state={state}
                onUpdate={update}
                onClose={close}
              />
            )}
            {state.stage === "release" && (
              <LookupReleaseStage
                state={state}
                onClose={close}
              />
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

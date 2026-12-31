import { Button, Modal } from "@charcuterie/ui"
import { useAtom, useSetAtom } from "jotai"
import {
  Check,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  X,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { apiBase } from "../../apiBase"
import { promptModalAtom } from "../../components/PromptModal/promptModalAtom"
import type { PromptOption } from "../../components/PromptModal/types"
import { videoPreviewModalAtom } from "../../components/VideoPreviewModal/videoPreviewModalAtom"
import { useIsContainerized } from "../../hooks/useIsContainerized"

// Top-level Play button uses a fixed key in the label map, since
// there's no path-distinct row id to peg it to. The per-row buttons
// key by file path (one per option index, guaranteed unique within
// a prompt). Choosing a literal that can never collide with a real
// path keeps the lookup simple.
const TOP_LEVEL_OPEN_KEY = "__top__"

const submitPromptChoice = async (
  jobId: string,
  promptId: string,
  selectedIndex: number,
) => {
  try {
    await fetch(`${apiBase}/jobs/${jobId}/input`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ promptId, selectedIndex }),
    })
  } catch (error) {
    console.error("Failed to submit prompt response", error)
  }
}

const cancelJob = async (jobId: string) => {
  try {
    await fetch(`${apiBase}/jobs/${jobId}`, {
      method: "DELETE",
    })
  } catch (error) {
    console.error("Failed to cancel job", error)
  }
}

const sortOptions = (
  options: PromptOption[],
): PromptOption[] =>
  options.toSorted((optionA, optionB) => {
    const isSkipA = optionA.index < 0
    const isSkipB = optionB.index < 0
    if (isSkipA && isSkipB) return 0
    if (isSkipA) return 1
    if (isSkipB) return -1
    const rankA = optionA.index === 0 ? 9.5 : optionA.index
    const rankB = optionB.index === 0 ? 9.5 : optionB.index
    return rankA - rankB
  })

const kbdChipClass =
  "text-[10px] font-mono bg-surface-sunken text-content-secondary px-1.5 py-0.5 rounded"

export const PromptModal = () => {
  const [promptData, setPromptData] =
    useAtom(promptModalAtom)
  const setVideoPreview = useSetAtom(videoPreviewModalAtom)
  const promptDataRef = useRef(promptData)
  promptDataRef.current = promptData
  // Shared with FileVideoPlayer and any other consumer — see
  // useIsContainerized for the once-per-store probe rationale.
  const isContainerized = useIsContainerized()
  // Per-button label so the "Launching…/Launched/Failed" feedback is
  // scoped to the button the user actually clicked, not blasted across
  // every Open-in-Player button in the row list.
  const [openStatuses, setOpenStatuses] = useState<
    Record<string, "launching" | "launched" | "failed">
  >({})

  const openInLocalPlayer = async (
    key: string,
    path: string,
  ) => {
    setOpenStatuses((prev) => ({
      ...prev,
      [key]: "launching",
    }))
    try {
      const resp = await fetch(
        `${apiBase}/files/open-external`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path }),
        },
      )
      const data = (await resp.json()) as {
        isOk: boolean
        error?: string
      }
      setOpenStatuses((prev) => ({
        ...prev,
        [key]: data.isOk ? "launched" : "failed",
      }))
    } catch {
      setOpenStatuses((prev) => ({
        ...prev,
        [key]: "failed",
      }))
    }
    setTimeout(() => {
      setOpenStatuses((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }, 1500)
  }

  const getLocalPlayerLabel = (
    status: "launching" | "launched" | "failed" | undefined,
  ) =>
    status === "launching"
      ? "Launching…"
      : status === "launched"
        ? "Launched"
        : status === "failed"
          ? "Failed"
          : "Open in Local Player"

  const getLocalPlayerIcon = (
    status: "launching" | "launched" | "failed" | undefined,
  ) =>
    status === "launching" ? (
      <Loader2
        aria-hidden="true"
        className="size-3.5 shrink-0 animate-spin"
      />
    ) : status === "launched" ? (
      <Check
        aria-hidden="true"
        className="size-3.5 shrink-0"
      />
    ) : status === "failed" ? (
      <X aria-hidden="true" className="size-3.5 shrink-0" />
    ) : (
      <ExternalLink
        aria-hidden="true"
        className="size-3.5 shrink-0"
      />
    )

  // Two distinct exits:
  //   • `dismiss()` — user closed the modal without answering. Pipeline
  //     stays suspended; promptData stays alive with isMinimized=true
  //     so StepCard can render a clickable "paused" badge to reopen.
  //   • `clear()`   — user picked an option or cancelled the job. The
  //     prompt is genuinely gone; wipe the atom outright.
  const dismiss = () =>
    setPromptData((prev) =>
      prev ? { ...prev, isMinimized: true } : prev,
    )
  const clear = () => setPromptData(null)

  const pick = async (selectedIndex: number) => {
    if (!promptData) return
    clear()
    await submitPromptChoice(
      promptData.jobId,
      promptData.promptId,
      selectedIndex,
    )
  }

  const handleCancelJob = async () => {
    if (!promptData) return
    const { jobId } = promptData
    clear()
    await cancelJob(jobId)
  }

  // Keyboard shortcuts:
  //   digits 0..9 — pick that option if it exists
  //   Space      — pick `-1` Skip if present
  //   Escape     — close the modal WITHOUT submitting/cancelling
  //                (universal UX — don't lose a job to an accidental Esc)
  //
  // No destructive shortcut: the visible red `Cancel job` button is the
  // sole cancel path. An earlier version bound Ctrl/Cmd+C here, but the
  // chord is too tightly fused to "copy" in muscle memory — fast users
  // would lose a long-running job by deselecting text and reflexively
  // hitting it. The visible button is unambiguous and reachable.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const current = promptDataRef.current
      if (!current) return
      // Minimized: the listener stays mounted but the modal is hidden.
      // Without this, a stray digit/Space would silently submit to a
      // prompt the user can't see, and Escape would re-minimize an
      // already-minimized atom — confusing in either direction.
      if (current.isMinimized) return

      if (event.key === "Escape") {
        event.preventDefault()
        // Minimize, don't clear — Escape is a dismissal, the job is
        // still waiting for input. StepCard reopens via its paused
        // badge once the user knows where to look.
        setPromptData((prev) =>
          prev ? { ...prev, isMinimized: true } : prev,
        )
        return
      }

      // Digit / Space are picks; modifier-chorded variants are
      // browser/OS shortcuts (Cmd+Space = Spotlight, Ctrl+1 = tab 1,
      // Alt+digit = bookmark, …) and must NOT also pick an option.
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return
      }

      const num = parseInt(event.key, 10)
      if (!Number.isNaN(num)) {
        const match = current.options.find(
          (option) => option.index === num,
        )
        if (match) {
          void submitPromptChoice(
            current.jobId,
            current.promptId,
            match.index,
          )
          setPromptData(null)
        }
        return
      }

      // Only the modern KeyboardEvent.key value — legacy IE/old-Firefox
      // emitted `"Spacebar"` here but no current browser does.
      if (event.key === " ") {
        const skipOption = current.options.find(
          (option) => option.index === -1,
        )
        if (skipOption) {
          event.preventDefault()
          void submitPromptChoice(
            current.jobId,
            current.promptId,
            -1,
          )
          setPromptData(null)
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () =>
      document.removeEventListener("keydown", handleKeyDown)
  }, [setPromptData])

  if (!promptData) return null

  const sortedOptions = sortOptions(promptData.options)
  const filePathsByIndex = new Map(
    (promptData.filePaths ?? []).map((entry) => [
      entry.index,
      entry.path,
    ]),
  )

  return (
    <Modal
      isVisible={!promptData.isMinimized}
      onClose={dismiss}
      aria-labelledby="prompt-message"
      className="w-full max-w-lg p-5"
    >
      <div className="flex flex-col gap-4">
        <p
          id="prompt-paused-banner"
          className="inline-flex items-center gap-1.5 text-xs text-intent-warning-content bg-intent-warning-surface border border-intent-warning-border rounded px-2 py-1.5"
        >
          <Pause
            aria-hidden="true"
            className="size-3.5 shrink-0"
          />
          The pipeline is paused waiting for your choice.
        </p>

        <div className="flex flex-col gap-1">
          {promptData.context && (
            <p
              id="prompt-context"
              className="text-content-secondary text-xs leading-snug"
            >
              {promptData.context}
            </p>
          )}
          <p
            id="prompt-message"
            className={
              promptData.subtitle || promptData.context
                ? "text-content-primary text-lg font-semibold leading-snug"
                : "text-content-primary text-sm leading-relaxed"
            }
          >
            {promptData.message}
          </p>
          {promptData.subtitle && (
            <p
              id="prompt-subtitle"
              className="text-content-secondary text-xs leading-snug break-all"
            >
              {promptData.subtitle}
            </p>
          )}
        </div>

        {promptData.filePath && (
          <div id="prompt-preview" className="flex gap-2">
            <Button
              iconStart={
                <Play
                  aria-hidden="true"
                  className="size-3.5"
                />
              }
              intent="success"
              appearance="solid"
              size="sm"
              onClick={() => {
                setVideoPreview({
                  path: promptData.filePath ?? "",
                })
              }}
            >
              Play
            </Button>
            {!isContainerized && promptData.filePath && (
              <Button
                iconStart={getLocalPlayerIcon(
                  openStatuses[TOP_LEVEL_OPEN_KEY],
                )}
                intent="neutral"
                appearance="soft"
                size="sm"
                title="Open this file in the OS default media player"
                onClick={() =>
                  void openInLocalPlayer(
                    TOP_LEVEL_OPEN_KEY,
                    promptData.filePath ?? "",
                  )
                }
              >
                {getLocalPlayerLabel(
                  openStatuses[TOP_LEVEL_OPEN_KEY],
                )}
              </Button>
            )}
          </div>
        )}

        <div
          id="prompt-options"
          className="flex flex-col gap-2"
        >
          {sortedOptions.map((option) => {
            const isSkip = option.index === -1
            const rowFilePath =
              filePathsByIndex.get(option.index) ?? null
            const keyHint =
              option.index >= 0 && option.index <= 9 ? (
                <span className="text-xs font-mono bg-surface-sunken px-1.5 py-0.5 rounded me-2">
                  {option.index}
                </span>
              ) : null

            if (rowFilePath) {
              // The right-most button owns rounded-r-lg. When the host
              // can launch an external player we tack a third button on
              // the end and shift the rounding to it; otherwise Play
              // stays right-most.
              const isShowingOpenInLocalPlayer =
                !isContainerized
              return (
                <div
                  key={option.index}
                  className="flex items-stretch gap-2 rounded-lg border border-border-default hover:border-border-focus transition-colors"
                >
                  <button
                    type="button"
                    className="flex-1 text-start text-sm px-4 py-2.5 rounded-s-lg text-content-primary hover:bg-intent-accent-surface"
                    onClick={() => void pick(option.index)}
                  >
                    {keyHint}
                    {option.label}
                  </button>
                  <button
                    type="button"
                    className={`inline-flex items-center gap-1 shrink-0 text-xs px-3 bg-intent-success-solid hover:bg-intent-success-solid-hover text-intent-success-on-solid font-medium${isShowingOpenInLocalPlayer ? "" : " rounded-e-lg"}`}
                    title="Preview this file before picking"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setVideoPreview({ path: rowFilePath })
                    }}
                  >
                    <Play
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                    Play
                  </button>
                  {isShowingOpenInLocalPlayer && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 shrink-0 text-xs px-3 rounded-e-lg bg-surface-sunken hover:bg-surface-raised text-content-secondary font-medium border-s border-border-default"
                      title="Open this file in the OS default media player"
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        void openInLocalPlayer(
                          rowFilePath,
                          rowFilePath,
                        )
                      }}
                    >
                      {getLocalPlayerIcon(
                        openStatuses[rowFilePath],
                      )}
                      {getLocalPlayerLabel(
                        openStatuses[rowFilePath],
                      )}
                    </button>
                  )}
                </div>
              )
            }

            return (
              <button
                type="button"
                key={option.index}
                className={`text-start text-sm px-4 py-2.5 rounded-lg border transition-colors ${
                  isSkip
                    ? "border-border-default text-content-secondary hover:bg-surface-sunken hover:text-content-primary"
                    : "border-border-default text-content-primary hover:bg-intent-accent-surface hover:border-border-focus"
                }`}
                onClick={() => void pick(option.index)}
              >
                {keyHint}
                {option.label}
              </button>
            )
          })}
        </div>

        <div
          id="prompt-keyboard-hints"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-content-secondary"
        >
          <span className="flex items-center gap-1">
            <kbd className={kbdChipClass}>0-9</kbd>Pick
            option
          </span>
          <span className="flex items-center gap-1">
            <kbd className={kbdChipClass}>Space</kbd>Skip
          </span>
          <span className="flex items-center gap-1">
            <kbd className={kbdChipClass}>Esc</kbd>Close
            (pipeline waits)
          </span>
        </div>

        <div
          id="prompt-action-bar"
          className="flex flex-wrap items-center gap-2 pt-3 border-t border-border-default"
        >
          <Button
            id="prompt-cancel-job"
            intent="danger"
            appearance="soft"
            size="sm"
            title="Cancel the running job (DELETE /jobs/:id)"
            onClick={() => void handleCancelJob()}
          >
            Cancel job
          </Button>
          <Button
            id="prompt-close"
            intent="neutral"
            appearance="soft"
            size="sm"
            title="Close this modal; the job will keep waiting for input"
            onClick={dismiss}
          >
            Close (job stays running)
          </Button>
          <span className="text-[10px] text-content-secondary">
            The pipeline will keep waiting for input.
          </span>
        </div>
      </div>
    </Modal>
  )
}

import { Badge, Button, IconButton } from "@charcuterie/ui"
import type {
  JobLogsEvent,
  JobStatus,
  ProviderCacheFallback,
} from "@mux-magic/api/api-types"
import { useAtom, useSetAtom } from "jotai"
import {
  Check,
  Clipboard,
  Minimize2,
  Square,
  X,
} from "lucide-react"
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { apiBase } from "../../apiBase"
import { promptModalAtom } from "../../components/PromptModal/promptModalAtom"
import { useTolerantEventSource } from "../../hooks/useTolerantEventSource"
import { Modal } from "../../primitives/Modal/Modal"
import { runningAtom } from "../../state/runAtoms"
import { setStepRunStatusAtom } from "../../state/stepAtoms"
import { ChildProgressTracker } from "../ChildProgressTracker/ChildProgressTracker"
import { ProviderCacheFallbackNotice } from "../ProviderCacheFallbackNotice/ProviderCacheFallbackNotice"
import { sequenceRunModalAtom } from "./sequenceRunModalAtom"

// ─── Status badge intents ─────────────────────────────────────────────────────

type StatusIntent =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"

const STATUS_INTENT: Record<JobStatus, StatusIntent> = {
  pending: "neutral",
  running: "warning",
  paused: "warning",
  completed: "success",
  failed: "danger",
  cancelled: "neutral",
  skipped: "neutral",
  exited: "info",
}

export const SequenceRunModal = () => {
  const [modalState, setModalState] = useAtom(
    sequenceRunModalAtom,
  )
  const setPromptData = useSetAtom(promptModalAtom)
  const setRunning = useSetAtom(runningAtom)
  const setStepRunStatus = useSetAtom(setStepRunStatusAtom)

  const [logs, setLogs] = useState<string[]>([])
  const [status, setStatus] = useState<JobStatus>("pending")
  const [isSeqDone, setIsSeqDone] = useState(false)
  // Keyed by the server's index, so the replay on an SSE reconnect
  // overwrites the copy it already sent instead of adding a second one.
  const [
    providerCacheFallbacksByIndex,
    setProviderCacheFallbacksByIndex,
  ] = useState<ReadonlyMap<number, ProviderCacheFallback>>(
    new Map(),
  )

  const logsEndRef = useRef<HTMLDivElement>(null)
  const prevModalJobIdRef = useRef<
    string | null | undefined
  >(undefined)

  // Auto-scroll logs to bottom on new lines.
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({
      behavior: "smooth",
    })
  }, [])

  // Sync status + log reset when a new job opens.
  useEffect(() => {
    if (modalState.mode === "closed") return
    if (prevModalJobIdRef.current === modalState.jobId)
      return
    prevModalJobIdRef.current = modalState.jobId
    setStatus(modalState.status)
    setLogs([])
    setIsSeqDone(false)
    setProviderCacheFallbacksByIndex(new Map())
  }, [modalState])

  const jobId =
    modalState.mode !== "closed" ? modalState.jobId : null

  const parentUrl = jobId
    ? `${apiBase}/jobs/${jobId}/logs`
    : null

  // ─── Parent SSE (sequence-level events) ────────────────────────────────────

  const handleParentMessage = useCallback(
    (data: JobLogsEvent) => {
      if ("type" in data && data.type === "step-started") {
        const startedStepId = data.stepId
        const childJobId = data.childJobId
        if (startedStepId) {
          setModalState((prev) => {
            if (prev.mode === "closed") return prev
            // Dedup by stepId: step-started events are replayed on SSE
            // (re)connect (see logRoutes step-event replay), so a
            // reconnect mid-sequence can deliver a step-started for a
            // child already being tracked. Without this guard the child
            // would mount twice (duplicate React key on stepId).
            if (
              prev.activeChildren.some(
                (child) => child.stepId === startedStepId,
              )
            )
              return prev
            return {
              ...prev,
              activeChildren: [
                ...prev.activeChildren,
                {
                  stepId: startedStepId,
                  jobId: childJobId,
                },
              ],
            }
          })
          setStepRunStatus({
            stepId: startedStepId,
            status: "running",
            jobId: childJobId,
          })
        }
        return
      }
      if ("type" in data && data.type === "step-finished") {
        if (data.stepId) {
          const finishedStepId = data.stepId
          // NOTE: deliberately NOT removing this child from
          // `activeChildren` on step-finished. The child's own
          // `isDone` event fires on a separate SSE stream
          // (/jobs/<childId>/logs) AFTER step-finished arrives on
          // the umbrella stream; if we unmount ChildProgressTracker
          // here, useLogStream's cleanup closes the child EventSource
          // before isDone is received, which means handleDone never
          // fires — the NSF summary (rename pairs, leftover files,
          // smart-match payload) is lost. Keep the tracker mounted
          // so it can render its post-completion report (rename list,
          // unrenamed files, Fix Unnamed button). The whole list is
          // cleared when the umbrella job hits isDone (below).
          setStepRunStatus({
            stepId: finishedStepId,
            status: data.status,
            jobId: null,
            error: data.error ?? null,
          })
        }
        return
      }
      if ("type" in data && data.type === "prompt") {
        // Sequence-level prompt event (also routed up from a child step
        // via the umbrella SSE on the parent). Without this branch the
        // pipeline blocks server-side and the UI just shows logs/keepalives.
        // jobId on the modal payload is the umbrella's — PromptModal
        // submits to /jobs/<umbrella>/input, which the job runner routes
        // to the correct waiting child observable by promptId.
        const promptJobId = jobId
        if (promptJobId) {
          setPromptData({
            jobId: promptJobId,
            promptId: data.promptId,
            message: data.message,
            options: data.options,
            filePath: data.filePath,
            filePaths: data.filePaths,
          })
        }
        return
      }
      if (
        "type" in data &&
        data.type === "provider-cache-fallback"
      ) {
        setProviderCacheFallbacksByIndex((previous) =>
          new Map(previous).set(data.index, data.fallback),
        )
        return
      }
      if ("line" in data) {
        setLogs((prev) => [...prev, data.line])
        return
      }
      if ("isDone" in data && data.isDone) {
        setStatus(data.status)
        if (data.providerCacheFallbacks) {
          setProviderCacheFallbacksByIndex(
            new Map(data.providerCacheFallbacks.entries()),
          )
        }
        setModalState((prev) =>
          prev.mode !== "closed"
            ? {
                ...prev,
                status: data.status,
                activeChildren: [],
              }
            : prev,
        )
        // Same stale-modal guard as useLogStream: clear the prompt if it
        // still belongs to the job that just terminated.
        const finishedJobId = jobId
        if (finishedJobId) {
          setPromptData((prev) =>
            prev && prev.jobId === finishedJobId
              ? null
              : prev,
          )
        }
        setIsSeqDone(true)
        setRunning(false)
      }
    },
    [
      jobId,
      setRunning,
      setStepRunStatus,
      setModalState,
      setPromptData,
    ],
  )

  const handleParentDisconnected = useCallback(() => {
    setStatus("failed")
    setModalState((prev) =>
      prev.mode !== "closed"
        ? { ...prev, activeChildren: [] }
        : prev,
    )
    setRunning(false)
  }, [setRunning, setModalState])

  useTolerantEventSource<JobLogsEvent>({
    url: parentUrl ?? "",
    isEnabled: parentUrl !== null && !isSeqDone,
    onMessage: handleParentMessage,
    onPossiblyDisconnected: handleParentDisconnected,
  })

  // ─── Actions ─────────────────────────────────────────────────────────────────

  // Send the modal to the background — the job keeps running, SSE stays alive.
  const sendToBackground = useCallback(() => {
    setModalState((prev) =>
      prev.mode !== "closed"
        ? { ...prev, mode: "background" }
        : prev,
    )
  }, [setModalState])

  // Closing the modal (✕ / backdrop) means different things depending on
  // whether the job is still active. A running (or pending) job keeps going
  // in the background and the badge tracks it. A job that already reached a
  // terminal state has nothing left to track, so closing dismisses it
  // outright — otherwise the terminal "Sequence completed" badge would stay
  // pinned to the header forever with no way to clear it (the Cancel button,
  // the only other route to "closed", is shown only while running).
  const dismissOrBackground = useCallback(() => {
    setModalState((prev) => {
      if (prev.mode === "closed") return prev
      const isActive =
        prev.status === "running" ||
        prev.status === "pending"
      return isActive
        ? { ...prev, mode: "background" }
        : { mode: "closed" }
    })
  }, [setModalState])

  // Cancel explicitly terminates the job server-side and closes the modal.
  const cancelJob = useCallback(async () => {
    const currentJobId = jobId
    if (currentJobId && status === "running") {
      try {
        await fetch(`${apiBase}/jobs/${currentJobId}`, {
          method: "DELETE",
        })
      } catch {
        // Best-effort cancel.
      }
    }
    setModalState({ mode: "closed" })
    setRunning(false)
  }, [jobId, status, setModalState, setRunning])

  const [copyStatus, setCopyStatus] = useState<
    "idle" | "copied" | "failed"
  >("idle")

  const copyLogs = useCallback(async () => {
    const text = logs.join("\n")
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus("copied")
    } catch {
      setCopyStatus("failed")
    }
    setTimeout(() => {
      setCopyStatus("idle")
    }, 1200)
  }, [logs])

  if (modalState.mode === "closed") return null

  const statusIntent = STATUS_INTENT[status] ?? "neutral"

  const activeChildren = modalState.activeChildren ?? []

  const modalTitle =
    modalState.source === "step"
      ? "Run Step"
      : "Run Sequence"

  return (
    <Modal
      isOpen={modalState.mode === "open"}
      onClose={dismissOrBackground}
      ariaLabel={modalTitle}
      className="w-full max-w-2xl"
    >
      {/* Layout only — the surface (border/rounding/elevation/85dvh clamp)
          is Charcuterie's Modal box; painting it again here is what produced
          the doubled frame. */}
      <div
        id="sequence-run-modal"
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border-default shrink-0">
          <span className="text-content-secondary text-sm font-medium">
            {modalTitle}
          </span>
          {modalState.jobId && (
            <span
              id="sequence-run-jobid"
              className="text-xs text-content-muted font-mono"
            >
              job {modalState.jobId}
            </span>
          )}
          <Badge
            id="sequence-run-status"
            intent={statusIntent}
            size="sm"
            className="ms-auto font-mono"
          >
            {status}
          </Badge>
          {status === "running" && (
            <Button
              iconStart={
                <Square
                  aria-hidden="true"
                  className="size-3.5"
                />
              }
              id="sequence-run-cancel-btn"
              intent="danger"
              appearance="soft"
              size="sm"
              onClick={() => void cancelJob()}
            >
              Cancel
            </Button>
          )}
          <IconButton
            label="Close"
            intent="neutral"
            appearance="ghost"
            size="sm"
            onClick={dismissOrBackground}
            className="ms-1"
          >
            <X aria-hidden="true" className="size-4" />
          </IconButton>
        </div>

        {/* Cached provider data — the values may be out of date */}
        <ProviderCacheFallbackNotice
          className="mx-4 mt-3 shrink-0"
          fallbacks={Array.from(
            providerCacheFallbacksByIndex.values(),
          )}
        />

        {/* Active child step progress bars */}
        {activeChildren.length > 0 && (
          <div className="overflow-y-auto max-h-48 shrink-0">
            {activeChildren.map((child) =>
              child.jobId ? (
                <ChildProgressTracker
                  key={child.stepId}
                  stepId={child.stepId}
                  jobId={child.jobId}
                />
              ) : null,
            )}
          </div>
        )}

        {/* Log output */}
        <pre
          id="sequence-run-logs"
          className="flex-1 overflow-y-auto text-xs font-mono text-content-secondary px-4 py-3 whitespace-pre-wrap wrap-break-word min-h-0"
        >
          {logs.join("\n")}
          <div ref={logsEndRef} />
        </pre>

        {/* Footer */}
        <div className="flex items-center gap-2 px-4 py-2 border-t border-border-default shrink-0">
          <Button
            iconStart={
              copyStatus === "copied" ? (
                <Check
                  aria-hidden="true"
                  className="size-3.5"
                />
              ) : copyStatus === "failed" ? (
                <X
                  aria-hidden="true"
                  className="size-3.5"
                />
              ) : (
                <Clipboard
                  aria-hidden="true"
                  className="size-3.5"
                />
              )
            }
            id="sequence-run-copy-btn"
            intent="neutral"
            appearance="soft"
            size="sm"
            onClick={() => void copyLogs()}
          >
            {copyStatus === "copied"
              ? "Copied"
              : copyStatus === "failed"
                ? "Failed"
                : "Copy logs"}
          </Button>
          {status === "running" && (
            <Button
              iconStart={
                <Minimize2
                  aria-hidden="true"
                  className="size-3.5"
                />
              }
              id="sequence-run-background-btn"
              intent="neutral"
              appearance="soft"
              size="sm"
              onClick={sendToBackground}
            >
              Run in background
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}

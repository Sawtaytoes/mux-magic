import {
  Accordion,
  Button,
  LogViewer,
} from "@charcuterie/ui"
import { useAtomValue } from "jotai"
import { Check, Clipboard, X } from "lucide-react"
import { useState } from "react"

import { getLogEntriesAtom } from "../../state/logEntriesAtom"

const LOGS_KEY = "logs"

// Per-step log block. Renders the lines `useLogStream` already
// dropped into this job's `getLogEntriesAtom`; no extra SSE
// subscription needed. Defaults to collapsed so the card stays
// scannable; the user expands it when they want to see what
// happened, and can copy the whole buffer to the clipboard.
//
// Restores the legacy v1 builder's "card shows logs you can copy"
// behavior — the React port previously dropped this and surfaced
// logs only inside SequenceRunModal, which closes after every run.
//
// The pane used to be a `<pre>` holding the whole buffer joined into one
// text node, with no following at all and no cap — a step that emits for an
// hour rendered every line and the pane never moved. `data-step-logs-body`
// went with it: a handle only the suite could see, replaced by the pane's
// accessible name.
//
// The pane mounts inside the collapsed panel, which `AccordionSection`
// renders `hidden` rather than unmounting. That used to open the log on its
// first line — no layout box means `scrollHeight 0` for `LogViewer`'s mount
// effect — and a local `DisclosedLogViewer` withheld the pane until the
// section had been opened once. `@charcuterie/ui@1.0.0` fixed it upstream
// with a `ResizeObserver`, so the workaround is gone and these are the two
// library components directly.
type Props = {
  jobId: string
}

export const StepLogs = ({ jobId }: Props) => {
  const entries = useAtomValue(getLogEntriesAtom(jobId))
  const [copyStatus, setCopyStatus] = useState<
    "idle" | "copied" | "failed"
  >("idle")

  if (entries.length === 0) {
    return null
  }

  const handleCopy = async () => {
    const text = entries
      .map((entry) => entry.line)
      .join("\n")
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus("copied")
    } catch {
      setCopyStatus("failed")
    }
    setTimeout(() => {
      setCopyStatus("idle")
    }, 1500)
  }

  const copyLabel =
    copyStatus === "copied"
      ? "Copied"
      : copyStatus === "failed"
        ? "Failed"
        : "Copy logs"

  const copyIcon =
    copyStatus === "copied" ? (
      <Check aria-hidden="true" className="size-3" />
    ) : copyStatus === "failed" ? (
      <X aria-hidden="true" className="size-3" />
    ) : (
      <Clipboard aria-hidden="true" className="size-3" />
    )

  return (
    <Accordion
      items={[
        {
          content: (
            <div className="flex flex-col gap-1">
              {/*
                Above the pane rather than in the trigger: `Accordion`'s
                trigger is a `<button>`, and a `<button>` inside one is
                invalid markup browsers repair by hoisting it out.
              */}
              <div className="flex justify-end">
                <Button
                  iconStart={copyIcon}
                  intent="neutral"
                  appearance="soft"
                  size="sm"
                  className="font-mono text-[10px]"
                  onClick={() => void handleCopy()}
                  title="Copy all log lines to clipboard"
                >
                  {copyLabel}
                </Button>
              </div>

              <LogViewer
                label={`Logs for step ${jobId}`}
                lines={entries.map((entry) => ({
                  key: entry.key,
                  text: entry.line,
                }))}
              />
            </div>
          ),
          key: LOGS_KEY,
          label: `Logs (${entries.length} line${entries.length === 1 ? "" : "s"})`,
        },
      ]}
    />
  )
}

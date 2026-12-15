import { act, render, screen } from "@testing-library/react"
import { createStore, Provider } from "jotai"
import { Profiler, useEffect } from "react"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { StepLogs } from "../components/StepCard/StepLogs"
import { useLogStream } from "./useLogStream"

// A reproducible measure of what a busy log stream costs the page: three
// jobs stream lines between them while each job's log view is mounted.
// Every line arrives as its own SSE message, the way a browser delivers
// them, and the frame clock is stubbed so a "frame" is exactly
// LINES_PER_FRAME messages on every machine. The render counts are exact;
// the timings are printed, not asserted.
//
// The suite streams 3,000 lines so it stays quick in all four windows. The
// pull request's numbers stream 20,000:
//
//   VITE_LOG_STREAM_BENCHMARK_LINES=20000 pnpm vitest run \
//     --project web-wide --test-timeout 900000 \
//     packages/web/src/hooks/useLogStream.benchmark.test.tsx

const JOB_IDS = ["job_one", "job_two", "job_three"]
// A mounted view whose job sends nothing. It must not render again at all,
// whichever other job is busy.
const QUIET_JOB_ID = "job_quiet"
const TOTAL_LINES = Number(
  import.meta.env.VITE_LOG_STREAM_BENCHMARK_LINES ?? 3_000,
)
const LINES_PER_FRAME = 100
const FRAME_COUNT = TOTAL_LINES / LINES_PER_FRAME
// `LogViewer` renders itself again once after its first lines arrive, apart
// from any write to the log; measured, it is one render per view.
const LOG_VIEWER_OWN_RENDERS = 1

type StubbedEventSource = {
  url: string
  readyState: number
  onmessage: ((event: MessageEvent) => void) | null
  onerror: (() => void) | null
  close: () => void
}

const eventSourcesByUrl = new Map<
  string,
  StubbedEventSource
>()
const frameCallbacksById = new Map<
  number,
  FrameRequestCallback
>()
const frameCounter = { nextId: 1 }

const runFrame = () => {
  act(() => {
    const callbacks = Array.from(
      frameCallbacksById.values(),
    )
    frameCallbacksById.clear()
    callbacks.forEach((callback) => {
      callback(performance.now())
    })
  })
}

const fireLine = ({
  jobId,
  eventId,
}: {
  jobId: string
  eventId: number
}) => {
  act(() => {
    eventSourcesByUrl
      .get(`/api/jobs/${jobId}/logs`)
      ?.onmessage?.({
        data: JSON.stringify({
          line: `${jobId} line ${eventId}`,
        }),
        lastEventId: String(eventId),
      } as MessageEvent)
  })
}

beforeEach(() => {
  eventSourcesByUrl.clear()
  frameCallbacksById.clear()
  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: FrameRequestCallback) => {
      const frameId = frameCounter.nextId
      frameCounter.nextId = frameId + 1
      frameCallbacksById.set(frameId, callback)
      return frameId
    },
  )
  vi.stubGlobal(
    "cancelAnimationFrame",
    (frameId: number) => {
      frameCallbacksById.delete(frameId)
    },
  )
  vi.stubGlobal(
    "EventSource",
    class implements StubbedEventSource {
      static CLOSED = 2
      url: string
      readyState = 1
      onmessage: ((event: MessageEvent) => void) | null =
        null
      onerror: (() => void) | null = null
      constructor(url: string) {
        this.url = url
        eventSourcesByUrl.set(url, this)
      }
      close() {
        this.readyState = 2
      }
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const StreamConnection = ({ jobId }: { jobId: string }) => {
  const { connect } = useLogStream(jobId)
  useEffect(() => {
    connect()
  }, [connect])
  return null
}

describe("useLogStream — a busy stream across three jobs", () => {
  test("each log view re-renders at most once per frame, and only for its own job", () => {
    const renderCountsByJobId = new Map(
      JOB_IDS.concat(QUIET_JOB_ID).map((jobId) => [
        jobId,
        0,
      ]),
    )
    const countRender = (jobId: string) => {
      renderCountsByJobId.set(
        jobId,
        (renderCountsByJobId.get(jobId) ?? 0) + 1,
      )
    }

    render(
      <Provider store={createStore()}>
        {JOB_IDS.map((jobId) => (
          <div key={jobId}>
            <StreamConnection jobId={jobId} />
            <Profiler
              id={jobId}
              onRender={() => countRender(jobId)}
            >
              <StepLogs jobId={jobId} />
            </Profiler>
          </div>
        ))}
        <Profiler
          id={QUIET_JOB_ID}
          onRender={() => countRender(QUIET_JOB_ID)}
        >
          <StepLogs jobId={QUIET_JOB_ID} />
        </Profiler>
      </Provider>,
    )

    const mountRenderCounts = new Map(renderCountsByJobId)
    const frameDurations = Array.from(
      { length: FRAME_COUNT },
      (_, frameIndex) => {
        const frameStart = performance.now()
        Array.from(
          { length: LINES_PER_FRAME },
          (_unused, lineIndex) =>
            frameIndex * LINES_PER_FRAME + lineIndex,
        ).forEach((lineNumber) => {
          fireLine({
            jobId: JOB_IDS[lineNumber % JOB_IDS.length],
            eventId: Math.floor(
              lineNumber / JOB_IDS.length,
            ),
          })
        })
        runFrame()
        return performance.now() - frameStart
      },
    )

    const totalMilliseconds = frameDurations.reduce(
      (sum, duration) => sum + duration,
      0,
    )
    const sortedDurations = frameDurations.toSorted(
      (left, right) => left - right,
    )
    const firstTenFrames = frameDurations
      .slice(0, 10)
      .reduce((sum, duration) => sum + duration, 0)
    const lastTenFrames = frameDurations
      .slice(-10)
      .reduce((sum, duration) => sum + duration, 0)
    const countRendersSinceMount = (jobId: string) =>
      (renderCountsByJobId.get(jobId) ?? 0) -
      (mountRenderCounts.get(jobId) ?? 0)
    const renderCounts = JOB_IDS.map(countRendersSinceMount)
    // Each busy view's accordion is labeled "Logs (<count> lines)".
    const deliveredLineCounts = screen
      .getAllByRole("button", {
        name: /^Logs \(\d+ lines?\)/,
      })
      .map((trigger) =>
        Number(trigger.textContent?.match(/\d+/)?.[0]),
      )

    console.info(
      JSON.stringify({
        benchmark: "useLogStream",
        totalLines: TOTAL_LINES,
        frames: FRAME_COUNT,
        renderCountsPerView: renderCounts,
        totalMilliseconds: Math.round(totalMilliseconds),
        medianFrameMilliseconds:
          Math.round(
            sortedDurations[Math.floor(FRAME_COUNT / 2)] *
              100,
          ) / 100,
        firstTenFramesMilliseconds:
          Math.round(firstTenFrames),
        lastTenFramesMilliseconds:
          Math.round(lastTenFrames),
      }),
    )

    expect(deliveredLineCounts).toHaveLength(JOB_IDS.length)
    expect(
      deliveredLineCounts.reduce(
        (sum, lineCount) => sum + lineCount,
        0,
      ),
    ).toBe(TOTAL_LINES)
    expect(countRendersSinceMount(QUIET_JOB_ID)).toBe(0)
    renderCounts.forEach((renderCount) => {
      expect(renderCount).toBeLessThanOrEqual(
        FRAME_COUNT + LOG_VIEWER_OWN_RENDERS,
      )
    })
  })
})

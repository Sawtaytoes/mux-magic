import { act, renderHook } from "@testing-library/react"
import { createStore, Provider } from "jotai"
import type { ReactNode } from "react"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { promptModalAtom } from "../components/PromptModal/promptModalAtom"
import { getLogEntriesAtom } from "../state/logEntriesAtom"
import { useLogStream } from "./useLogStream"

// Minimal EventSource stub: tests fire events synchronously through
// the captured onmessage handler instead of running a real SSE server.
type StubbedEventSource = {
  url: string
  readyState: number
  onmessage: ((event: MessageEvent) => void) | null
  onerror: (() => void) | null
  close: () => void
}

let lastEventSource: StubbedEventSource | null = null

const fireMessage = (data: unknown) => {
  lastEventSource?.onmessage?.({
    data: JSON.stringify(data),
    lastEventId: "",
  } as MessageEvent)
}

const fireLine = ({
  line,
  eventId,
}: {
  line: string
  eventId: string
}) => {
  lastEventSource?.onmessage?.({
    data: JSON.stringify({ line }),
    lastEventId: eventId,
  } as MessageEvent)
}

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

beforeEach(() => {
  lastEventSource = null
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
        lastEventSource = this
      }
      close() {
        this.readyState = 2
      }
    },
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const wrapWithStore =
  (store: ReturnType<typeof createStore>) =>
  ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )

describe("useLogStream — prompt routing", () => {
  test("sets promptModalAtom when a 'prompt' SSE event arrives", () => {
    const store = createStore()
    const { result } = renderHook(
      () => useLogStream("job_abc"),
      { wrapper: wrapWithStore(store) },
    )

    act(() => {
      result.current.connect()
    })

    act(() => {
      fireMessage({
        type: "prompt",
        promptId: "p_1",
        message: "Pick a category",
        options: [
          { index: 0, label: "featurette" },
          { index: -1, label: "Skip" },
        ],
        filePath: "C:\\videos\\t17.mkv",
      })
    })

    const promptData = store.get(promptModalAtom)
    expect(promptData).not.toBeNull()
    expect(promptData?.jobId).toBe("job_abc")
    expect(promptData?.promptId).toBe("p_1")
    expect(promptData?.message).toBe("Pick a category")
    expect(promptData?.options).toEqual([
      { index: 0, label: "featurette" },
      { index: -1, label: "Skip" },
    ])
    expect(promptData?.filePath).toBe("C:\\videos\\t17.mkv")
  })

  test("clears promptModalAtom when this job's 'isDone' arrives (modal must not survive cancel/complete)", () => {
    const store = createStore()
    store.set(promptModalAtom, {
      jobId: "job_abc",
      promptId: "p_open",
      message: "Still waiting",
      options: [{ index: -1, label: "Skip" }],
    })
    const { result } = renderHook(
      () => useLogStream("job_abc"),
      { wrapper: wrapWithStore(store) },
    )

    act(() => {
      result.current.connect()
    })

    act(() => {
      fireMessage({ isDone: true, status: "cancelled" })
    })

    expect(store.get(promptModalAtom)).toBeNull()
  })

  test("does NOT clear promptModalAtom when 'isDone' arrives for a DIFFERENT job", () => {
    const store = createStore()
    const otherJobsPrompt = {
      jobId: "job_other",
      promptId: "p_other",
      message: "Other job's prompt",
      options: [{ index: -1, label: "Skip" }],
    }
    store.set(promptModalAtom, otherJobsPrompt)
    const { result } = renderHook(
      () => useLogStream("job_abc"),
      { wrapper: wrapWithStore(store) },
    )

    act(() => {
      result.current.connect()
    })

    act(() => {
      fireMessage({ isDone: true, status: "completed" })
    })

    expect(store.get(promptModalAtom)).toEqual(
      otherJobsPrompt,
    )
  })
})

describe("useLogStream — log lines", () => {
  const connectToJob = ({
    jobId,
    onDone,
  }: {
    jobId: string
    onDone?: () => void
  }) => {
    const store = createStore()
    const hook = renderHook(
      () => useLogStream(jobId, onDone),
      { wrapper: wrapWithStore(store) },
    )
    act(() => {
      hook.result.current.connect()
    })
    return { hook, store }
  }

  test("waits for the next frame, then writes that frame's lines once, in arrival order", () => {
    const { store } = connectToJob({ jobId: "job_order" })
    const logEntriesAtom = getLogEntriesAtom("job_order")
    const writes = vi.fn()
    store.sub(logEntriesAtom, writes)

    act(() => {
      fireLine({ line: "first", eventId: "0" })
      fireLine({ line: "second", eventId: "1" })
      fireLine({ line: "third", eventId: "2" })
    })

    expect(store.get(logEntriesAtom)).toEqual([])

    runFrame()

    expect(writes).toHaveBeenCalledTimes(1)
    expect(store.get(logEntriesAtom)).toEqual([
      { key: "0", line: "first" },
      { key: "1", line: "second" },
      { key: "2", line: "third" },
    ])

    act(() => {
      fireLine({ line: "fourth", eventId: "3" })
    })
    runFrame()

    expect(writes).toHaveBeenCalledTimes(2)
    expect(
      store.get(logEntriesAtom).map(({ line }) => line),
    ).toEqual(["first", "second", "third", "fourth"])
  })

  test("keys a line without an event id by its position across frames", () => {
    const { store } = connectToJob({ jobId: "job_unkeyed" })

    act(() => {
      fireLine({ line: "a", eventId: "" })
      fireLine({ line: "b", eventId: "" })
    })
    runFrame()
    act(() => {
      fireLine({ line: "c", eventId: "" })
    })
    runFrame()

    expect(
      store.get(getLogEntriesAtom("job_unkeyed")),
    ).toEqual([
      { key: "0", line: "a" },
      { key: "1", line: "b" },
      { key: "2", line: "c" },
    ])
  })

  test("does not append lines the server replays after a reconnect", () => {
    const { hook, store } = connectToJob({
      jobId: "job_replay",
    })

    act(() => {
      fireLine({ line: "line 0", eventId: "0" })
      fireLine({ line: "line 1", eventId: "1" })
    })

    act(() => {
      if (lastEventSource) {
        lastEventSource.readyState = 2
        lastEventSource.onerror?.()
      }
      hook.result.current.connect()
    })

    act(() => {
      fireLine({ line: "line 0", eventId: "0" })
      fireLine({ line: "line 1", eventId: "1" })
      fireLine({ line: "line 2", eventId: "2" })
    })
    runFrame()

    expect(
      store
        .get(getLogEntriesAtom("job_replay"))
        .map(({ key }) => key),
    ).toEqual(["0", "1", "2"])
  })

  test("writes the waiting lines before it reports the job done", () => {
    const linesSeenWhenDone = vi.fn()
    const { store } = connectToJob({
      jobId: "job_done",
      onDone: () => {
        linesSeenWhenDone(
          store.get(getLogEntriesAtom("job_done")).length,
        )
      },
    })

    act(() => {
      fireLine({ line: "last words", eventId: "0" })
      fireMessage({ isDone: true, status: "completed" })
    })

    expect(linesSeenWhenDone).toHaveBeenCalledWith(1)
    expect(frameCallbacksById.size).toBe(0)
  })

  test("writes the waiting lines when the view unmounts", () => {
    const { hook, store } = connectToJob({
      jobId: "job_unmount",
    })

    act(() => {
      fireLine({ line: "in flight", eventId: "0" })
    })
    hook.unmount()

    expect(
      store.get(getLogEntriesAtom("job_unmount")),
    ).toEqual([{ key: "0", line: "in flight" }])
    expect(frameCallbacksById.size).toBe(0)
  })

  test("a line for one job leaves another job's lines untouched", () => {
    const { store } = connectToJob({ jobId: "job_busy" })
    const quietJobWrites = vi.fn()
    store.sub(
      getLogEntriesAtom("job_quiet"),
      quietJobWrites,
    )

    act(() => {
      fireLine({ line: "busy", eventId: "0" })
    })
    runFrame()

    expect(quietJobWrites).not.toHaveBeenCalled()
    expect(
      store.get(getLogEntriesAtom("job_busy")),
    ).toEqual([{ key: "0", line: "busy" }])
  })
})

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { createFrameBatcher } from "./createFrameBatcher"

const frameCallbacksById = new Map<
  number,
  FrameRequestCallback
>()
const frameCounter = { nextId: 1 }

const runFrame = () => {
  const callbacks = Array.from(frameCallbacksById.values())
  frameCallbacksById.clear()
  callbacks.forEach((callback) => {
    callback(performance.now())
  })
}

beforeEach(() => {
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
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe(createFrameBatcher.name, () => {
  test("delivers everything added before a frame in one call, in order", () => {
    const onFlush = vi.fn()
    const batcher = createFrameBatcher<string>({ onFlush })

    batcher.add("first")
    batcher.add("second")
    batcher.add("third")

    expect(onFlush).not.toHaveBeenCalled()
    expect(frameCallbacksById.size).toBe(1)

    runFrame()

    expect(onFlush).toHaveBeenCalledTimes(1)
    expect(onFlush).toHaveBeenCalledWith([
      "first",
      "second",
      "third",
    ])
  })

  test("starts a new batch after each frame", () => {
    const onFlush = vi.fn()
    const batcher = createFrameBatcher<string>({ onFlush })

    batcher.add("first")
    runFrame()
    batcher.add("second")
    runFrame()
    runFrame()

    expect(onFlush.mock.calls).toEqual([
      [["first"]],
      [["second"]],
    ])
  })

  test("flush delivers waiting items now and cancels their frame", () => {
    const onFlush = vi.fn()
    const batcher = createFrameBatcher<string>({ onFlush })

    batcher.add("first")
    batcher.flush()

    expect(onFlush).toHaveBeenCalledWith(["first"])
    expect(frameCallbacksById.size).toBe(0)

    runFrame()

    expect(onFlush).toHaveBeenCalledTimes(1)
  })

  test("flush with nothing waiting does nothing", () => {
    const onFlush = vi.fn()
    const batcher = createFrameBatcher<string>({ onFlush })

    batcher.flush()

    expect(onFlush).not.toHaveBeenCalled()
  })
})

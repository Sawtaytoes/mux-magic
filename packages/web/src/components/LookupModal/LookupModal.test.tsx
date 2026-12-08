import {
  cleanup,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createStore, Provider } from "jotai"
import {
  afterEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

import { lookupModalAtom } from "../../components/LookupModal/lookupModalAtom"
import { LookupModal } from "./LookupModal"

const renderWithStore = (
  store: ReturnType<typeof createStore>,
) =>
  render(
    <Provider store={store}>
      <LookupModal />
    </Provider>,
  )

const baseState = {
  lookupType: "mal" as const,
  stepId: "step-1",
  fieldName: "malId",
  companionNameField: "malName" as string | null,
  stage: "search" as const,
  searchTerm: "",
  searchError: null,
  results: null,
  formatFilter: "all",
  selectedGroup: null,
  selectedVariant: null,
  selectedFid: null,
  releases: null,
  releasesDebug: null,
  releasesError: null,
  isLoading: false,
}

describe("LookupModal", () => {
  test("renders nothing when lookupModalAtom is null", () => {
    const store = createStore()
    renderWithStore(store)
    expect(screen.queryByText(/Look up/i)).toBeNull()
  })

  test("renders the MAL lookup title when open", () => {
    const store = createStore()
    store.set(lookupModalAtom, baseState)
    renderWithStore(store)
    expect(
      screen.getByText("Look up MAL ID"),
    ).toBeInTheDocument()
  })

  test("renders the search input", () => {
    const store = createStore()
    store.set(lookupModalAtom, baseState)
    renderWithStore(store)
    expect(
      screen.getByPlaceholderText("Search…"),
    ).toBeInTheDocument()
  })

  test("updates searchTerm as user types", async () => {
    const store = createStore()
    store.set(lookupModalAtom, baseState)
    renderWithStore(store)
    await userEvent.type(
      screen.getByPlaceholderText("Search…"),
      "Evangelion",
    )
    expect(store.get(lookupModalAtom)?.searchTerm).toBe(
      "Evangelion",
    )
  })

  test("closes the modal when ✕ is clicked", async () => {
    const store = createStore()
    store.set(lookupModalAtom, baseState)
    renderWithStore(store)
    await userEvent.click(screen.getByTitle("Close"))
    expect(store.get(lookupModalAtom)).toBeNull()
  })

  test("shows Back button only in variant and release stages", () => {
    const store = createStore()
    store.set(lookupModalAtom, {
      ...baseState,
      stage: "variant" as const,
    })
    renderWithStore(store)
    expect(
      screen.getByRole("button", { name: /← Back/i }),
    ).toBeInTheDocument()
  })

  test("shows DVDCompare format filter buttons for dvdcompare lookup type", () => {
    const store = createStore()
    store.set(lookupModalAtom, {
      ...baseState,
      lookupType: "dvdcompare" as const,
    })
    renderWithStore(store)
    expect(
      screen.getByRole("button", { name: "Blu-ray 4K" }),
    ).toBeInTheDocument()
  })
})

describe("LookupModal initial focus", () => {
  // A loaded browser can run the next animation frame long after a
  // short timer. The dialog's focus manager focuses in an animation
  // frame, so this holds every frame back to reproduce that load.
  const LATE_FRAME_MILLISECONDS = 200

  // Each delayed frame, by the frame id the mock handed out, mapped to
  // its timer id until it has run. Mocked ids start far above any
  // native frame id, so a native id from an earlier test is never
  // mistaken for one of these.
  const pendingFrames = new Map<number, number>()
  const frameCounts = { nextFrameId: 1_000_000_000, ran: 0 }

  const delayAnimationFrames = () => {
    const nativeCancelAnimationFrame =
      window.cancelAnimationFrame.bind(window)
    vi.spyOn(
      window,
      "requestAnimationFrame",
    ).mockImplementation((callback) => {
      const frameId = frameCounts.nextFrameId
      frameCounts.nextFrameId += 1
      const timerId = window.setTimeout(() => {
        pendingFrames.delete(frameId)
        frameCounts.ran += 1
        callback(performance.now())
      }, LATE_FRAME_MILLISECONDS)
      pendingFrames.set(frameId, timerId)
      return frameId
    })
    vi.spyOn(
      window,
      "cancelAnimationFrame",
    ).mockImplementation((frameId) => {
      const timerId = pendingFrames.get(frameId)
      if (timerId === undefined) {
        nativeCancelAnimationFrame(frameId)
        return
      }
      pendingFrames.delete(frameId)
      window.clearTimeout(timerId)
    })
  }

  // Waits until a delayed frame has run and none is left, so the
  // assertion comes after the focus manager's frame however long the
  // browser took to queue it. It keeps the suite's configured timeout.
  const waitForDelayedFrames = () =>
    waitFor(() => {
      expect(frameCounts.ran).toBeGreaterThan(0)
      expect(pendingFrames.size).toBe(0)
    })

  test("focuses the search input, not the Close button, when animation frames run late", async () => {
    pendingFrames.clear()
    frameCounts.ran = 0
    delayAnimationFrames()
    const store = createStore()
    store.set(lookupModalAtom, baseState)
    renderWithStore(store)

    await waitForDelayedFrames()

    expect(
      screen.getByPlaceholderText("Search…"),
    ).toHaveFocus()
  })

  test("focuses the search input after Back from the variant stage", async () => {
    const store = createStore()
    store.set(lookupModalAtom, {
      ...baseState,
      stage: "variant" as const,
    })
    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: /← Back/i }),
    )

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText("Search…"),
      ).toHaveFocus()
    })
  })

  test("keeps the first tabbable element as the initial focus on a stage without the search input", async () => {
    const store = createStore()
    store.set(lookupModalAtom, {
      ...baseState,
      stage: "variant" as const,
    })
    renderWithStore(store)

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /← Back/i }),
      ).toHaveFocus()
    })
  })
})

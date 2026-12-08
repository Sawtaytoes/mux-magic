import {
  cleanup,
  render,
  screen,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  createStore,
  Provider,
  useAtomValue,
  useSetAtom,
} from "jotai"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { isGroup } from "../jobs/sequenceUtils"
import {
  canRedoAtom,
  canUndoAtom,
  redoStackAtom,
  scrollToStepAtom,
  undoStackAtom,
} from "../state/historyAtoms"
import { addStepToGroupAtom } from "../state/stepAtoms"
import { stepsAtom } from "../state/stepsAtom"
import type { Group, Step } from "../types"
import { useBuilderActions } from "./useBuilderActions"
import { useScrollToAffectedStep } from "./useScrollToAffectedStep"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/*
 * These tests wait on the ORDER of events, never on a clock.
 *
 * The hook scrolls in an animation frame. Undo, redo, and paste set the
 * scroll target only after their View Transition finishes. A real
 * transition plays a cross-fade first, and on a loaded host with a
 * large window that took up to 1 second, which is all of `waitFor`'s
 * default budget. So most tests that go through `runWithViewTransition`
 * replace the transition with one that applies the change at once and
 * settles immediately. One undo test keeps the real transition and
 * awaits its `finished` promise instead of a clock.
 */
const mockInstantViewTransition = ({
  finished = Promise.resolve(),
}: {
  finished?: Promise<void>
} = {}) =>
  vi
    .spyOn(document, "startViewTransition")
    .mockImplementation(
      (update) =>
        ({
          // Building this property runs the update at once, before the
          // transition is returned, and settles when the update is done.
          updateCallbackDone: Promise.resolve(
            (update as () => void)?.(),
          ),
          ready: Promise.resolve(),
          finished,
          skipTransition: () => {},
        }) as unknown as ViewTransition,
    )

/*
 * Resolves after every scroll the hook has already scheduled has run.
 * The zero-length timeout is an ordering step, not a delay: a task runs
 * only after all pending promise callbacks, so a transition's `.then`
 * has set the scroll target and the hook has requested its frame. The
 * browser runs animation-frame callbacks in the order they were
 * requested, so the frame requested here runs after the hook's.
 */
const waitForScheduledScrolls = async () => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve()
    })
  })
}

const makeStep = (id: string): Step => ({
  id,
  alias: "",
  command: "",
  params: {},
  links: {},
  status: null,
  error: null,
  isCollapsed: false,
})

const renderItem = (item: Step | Group) => {
  if (isGroup(item)) {
    return (
      <div key={item.id} data-group={item.id}>
        {item.steps.map((step) => (
          <div key={step.id} id={`step-${step.id}`} />
        ))}
      </div>
    )
  }
  return <div key={item.id} id={`step-${item.id}`} />
}

const Harness = () => {
  useScrollToAffectedStep()
  const {
    undo,
    redo,
    insertStep,
    insertGroup,
    pasteCardAt,
  } = useBuilderActions()
  const addStepToGroup = useSetAtom(addStepToGroupAtom)
  const scrollToStep = useSetAtom(scrollToStepAtom)
  const items = useAtomValue(stepsAtom)
  return (
    <>
      {items.map(renderItem)}
      <button type="button" onClick={undo}>
        Undo
      </button>
      <button type="button" onClick={redo}>
        Redo
      </button>
      <button
        type="button"
        onClick={() => insertStep(items.length)}
      >
        Insert Step At End
      </button>
      <button
        type="button"
        onClick={() => insertGroup(items.length, false)}
      >
        Insert Group At End
      </button>
      <button
        type="button"
        onClick={() => {
          const firstGroup = items.find(isGroup) as
            | Group
            | undefined
          if (!firstGroup) return
          const newId = addStepToGroup(firstGroup.id)
          if (newId) scrollToStep(newId)
        }}
      >
        Add Step To First Group
      </button>
      <button
        type="button"
        onClick={() => {
          void pasteCardAt({})
        }}
      >
        Paste At End
      </button>
    </>
  )
}

const renderWithStore = (
  store: ReturnType<typeof createStore>,
) =>
  render(
    <Provider store={store}>
      <Harness />
    </Provider>,
  )

describe("useScrollToAffectedStep", () => {
  let scrollIntoViewSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    scrollIntoViewSpy = vi.fn()
    Element.prototype.scrollIntoView =
      scrollIntoViewSpy as unknown as typeof Element.prototype.scrollIntoView
  })

  test("scrolls to a step restored by undo", async () => {
    const allSteps = Array.from(
      { length: 10 },
      (_, index) => makeStep(`step${index + 1}`),
    )
    const stepsWithoutStep7 = allSteps.filter(
      (step) => step.id !== "step7",
    )

    const store = createStore()
    store.set(undoStackAtom, [
      {
        steps: allSteps,
        paths: [],
      },
    ])
    store.set(canUndoAtom, true)
    store.set(stepsAtom, stepsWithoutStep7)
    mockInstantViewTransition()

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: "Undo" }),
    )
    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
    const step7El = document.getElementById("step-step7")
    expect(step7El).not.toBeNull()
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(step7El)
  })

  test("scrolls to a step restored by undo after a real View Transition finishes", async () => {
    const allSteps = [
      makeStep("stepA"),
      makeStep("stepB"),
      makeStep("stepC"),
    ]
    const stepsWithoutB = allSteps.filter(
      (step) => step.id !== "stepB",
    )

    const store = createStore()
    store.set(undoStackAtom, [
      {
        steps: allSteps,
        paths: [],
      },
    ])
    store.set(canUndoAtom, true)
    store.set(stepsAtom, stepsWithoutB)
    // Calls through to the browser's own transition, and records it.
    const startViewTransitionSpy = vi.spyOn(
      document,
      "startViewTransition",
    )

    renderWithStore(store)

    // `runWithViewTransition` skips the browser's transition in a hidden
    // document. Each Vitest session runs in its own Playwright context
    // with one visible page. If a harness change ever hides it, this
    // names the cause instead of the call count below.
    expect(
      document.visibilityState,
      "the test page must be visible to run a real View Transition",
    ).toBe("visible")

    await userEvent.click(
      screen.getByRole("button", { name: "Undo" }),
    )
    // The undo must have gone through the browser's transition, not the
    // direct update a hidden document gets. However long the cross-fade
    // takes, wait for it to finish.
    expect(startViewTransitionSpy).toHaveBeenCalledTimes(1)
    const transition = startViewTransitionSpy.mock
      .results[0].value as ViewTransition
    await transition.finished
    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
    const stepBElement =
      document.getElementById("step-stepB")
    expect(stepBElement).not.toBeNull()
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(
      stepBElement,
    )
  })

  test("scrolls with behavior:auto when prefers-reduced-motion is set", async () => {
    const allSteps = [makeStep("stepA"), makeStep("stepB")]
    const stepsWithoutB = [makeStep("stepA")]

    const store = createStore()
    store.set(undoStackAtom, [
      {
        steps: allSteps,
        paths: [],
      },
    ])
    store.set(canUndoAtom, true)
    store.set(stepsAtom, stepsWithoutB)

    // A spy, not a redefined property, so `vi.restoreAllMocks` puts the
    // real `matchMedia` back for the tests after this one.
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      addListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList)
    mockInstantViewTransition()

    renderWithStore(store)
    await userEvent.click(
      screen.getByRole("button", { name: "Undo" }),
    )
    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({
      behavior: "auto",
      block: "center",
    })
  })

  test("does not scroll when undo restores an empty state", async () => {
    const store = createStore()
    const steps = [makeStep("step1"), makeStep("step2")]
    store.set(undoStackAtom, [
      {
        steps: [],
        paths: [],
      },
    ])
    store.set(canUndoAtom, true)
    store.set(stepsAtom, steps)
    mockInstantViewTransition()

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: "Undo" }),
    )
    await waitForScheduledScrolls()

    // The undo ran: without this, a click that did nothing would pass.
    expect(store.get(stepsAtom)).toEqual([])
    expect(scrollIntoViewSpy).not.toHaveBeenCalled()
  })

  test("scrolls to the new step when insertStep is called at the end", async () => {
    const initial = Array.from({ length: 5 }, (_, index) =>
      makeStep(`step${index + 1}`),
    )
    const store = createStore()
    store.set(stepsAtom, initial)

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", {
        name: "Insert Step At End",
      }),
    )

    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    const items = store.get(stepsAtom)
    const newStep = items[items.length - 1] as Step
    expect(newStep.id).toMatch(/^step_[a-z0-9]{4}$/)
    const newStepEl = document.getElementById(
      `step-${newStep.id}`,
    )
    expect(newStepEl).not.toBeNull()
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(
      newStepEl,
    )
  })

  test("scrolls to the new step inside a group when insertGroup is called", async () => {
    const store = createStore()
    store.set(stepsAtom, [makeStep("existing")])

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", {
        name: "Insert Group At End",
      }),
    )

    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    // The scroll target should be the new step inside the group, not
    // the group container itself.
    const items = store.get(stepsAtom)
    const newGroup = items[items.length - 1] as Group
    const innerStep = newGroup.steps[0]
    expect(innerStep.id).toMatch(/^step_[a-z0-9]{4}$/)
    const newStepEl = document.getElementById(
      `step-${innerStep.id}`,
    )
    expect(newStepEl).not.toBeNull()
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(
      newStepEl,
    )
  })

  test("scrolls to the new step when addStepToGroup appends inside a group", async () => {
    const existingStep = makeStep("inGroupA")
    const group: Group = {
      kind: "group",
      id: "groupA",
      label: "",
      isParallel: false,
      isCollapsed: false,
      steps: [existingStep],
    }
    const store = createStore()
    store.set(stepsAtom, [group])

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", {
        name: "Add Step To First Group",
      }),
    )

    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    const updatedGroup = store.get(stepsAtom)[0] as Group
    const newStep =
      updatedGroup.steps[updatedGroup.steps.length - 1]
    expect(newStep.id).toMatch(/^step_[a-z0-9]{4}$/)
    const newStepEl = document.getElementById(
      `step-${newStep.id}`,
    )
    expect(newStepEl).not.toBeNull()
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(
      newStepEl,
    )
  })

  test("scrolls to the first pasted step after pasteCardAt", async () => {
    const pastedYaml = [
      "paths: {}",
      "steps:",
      "  - id: pasted_one",
      "    command: ''",
      "  - id: pasted_two",
      "    command: ''",
    ].join("\n")
    vi.spyOn(
      navigator.clipboard,
      "readText",
    ).mockResolvedValue(pastedYaml)
    mockInstantViewTransition()

    const store = createStore()
    store.set(stepsAtom, [makeStep("existing")])

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: "Paste At End" }),
    )

    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    // The first pasted step (pasted_one) should be the scroll target.
    // loadYamlFromText preserves source ids when they don't collide
    // with existingIds, and "existing" is the only seeded id.
    const target = scrollIntoViewSpy.mock.contexts[0]
    expect(target).toBeInstanceOf(HTMLElement)
    expect((target as HTMLElement).id).toBe(
      "step-pasted_one",
    )
  })

  test("scrolls into the first child step when pasting a group at the top level", async () => {
    const pastedYaml = [
      "paths: {}",
      "steps:",
      "  - kind: group",
      "    id: pasted_group",
      "    isParallel: false",
      "    steps:",
      "      - id: child_one",
      "        command: ''",
      "      - id: child_two",
      "        command: ''",
    ].join("\n")
    vi.spyOn(
      navigator.clipboard,
      "readText",
    ).mockResolvedValue(pastedYaml)
    mockInstantViewTransition()

    const store = createStore()
    store.set(stepsAtom, [makeStep("existing")])

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: "Paste At End" }),
    )

    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    // For a top-level group paste the scroll target should descend into
    // the group's first child (the group container has no `#step-<id>`).
    const target = scrollIntoViewSpy.mock.contexts[0]
    expect(target).toBeInstanceOf(HTMLElement)
    expect((target as HTMLElement).id).toBe(
      "step-child_one",
    )
  })

  test("paste does not override a more recent insert that happens during the view transition", async () => {
    // Single-step paste so result.steps[0].id is predictable.
    const pastedYaml = [
      "paths: {}",
      "steps:",
      "  - id: pasted_one",
      "    command: ''",
    ].join("\n")
    vi.spyOn(
      navigator.clipboard,
      "readText",
    ).mockResolvedValue(pastedYaml)

    // Hold the view transition open until the test releases it. This
    // simulates the real-world race: paste's transition is still
    // animating when the user clicks "+ step".
    const {
      promise: finishedPromise,
      resolve: releaseFinished,
    } = Promise.withResolvers<void>()
    mockInstantViewTransition({ finished: finishedPromise })

    const store = createStore()
    store.set(stepsAtom, [makeStep("existing")])

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: "Paste At End" }),
    )
    // The paste has applied its DOM mutation, but its scroll trigger
    // waits on the still-pending finishedPromise.
    await waitForScheduledScrolls()
    expect(
      store.get(stepsAtom).map((item) => item.id),
    ).toContain("pasted_one")
    expect(scrollIntoViewSpy).not.toHaveBeenCalled()

    // Now the user clicks "+ step" while the paste transition is
    // still pending. The new step gets a random `step_xxxx` id.
    await userEvent.click(
      screen.getByRole("button", {
        name: "Insert Step At End",
      }),
    )

    // The insert's scroll fires in the next frame (no transition wait).
    await waitForScheduledScrolls()
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
    const insertTarget = scrollIntoViewSpy.mock
      .contexts[0] as HTMLElement
    expect(insertTarget.id).toMatch(
      /^step-step_[a-z0-9]{4}$/,
    )

    // Now release the paste transition. Its delayed scroll trigger
    // must NOT override the insert that happened in the meantime.
    releaseFinished()
    // Let the .then chain run, and any frame it requests.
    await waitForScheduledScrolls()

    // Still only one scroll, still on the insert's target.
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(
      insertTarget,
    )
  })

  test("scrolls to a step restored by redo", async () => {
    const allSteps = [
      makeStep("stepX"),
      makeStep("stepY"),
      makeStep("stepZ"),
    ]
    const stepsWithoutZ = allSteps.filter(
      (step) => step.id !== "stepZ",
    )

    const store = createStore()
    store.set(redoStackAtom, [
      {
        steps: allSteps,
        paths: [],
      },
    ])
    store.set(canRedoAtom, true)
    store.set(stepsAtom, stepsWithoutZ)
    mockInstantViewTransition()

    renderWithStore(store)

    await userEvent.click(
      screen.getByRole("button", { name: "Redo" }),
    )

    await waitForScheduledScrolls()

    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    const stepZEl = document.getElementById("step-stepZ")
    expect(stepZEl).not.toBeNull()
    expect(scrollIntoViewSpy.mock.contexts[0]).toBe(stepZEl)
  })
})

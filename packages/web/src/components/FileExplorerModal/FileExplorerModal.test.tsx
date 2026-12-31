import {
  cleanup,
  render,
  screen,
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

import { audioPreviewModalAtom } from "../../components/AudioPreviewModal/audioPreviewModalAtom"
import { fileExplorerAtom } from "../../components/FileExplorerModal/fileExplorerAtom"
import { imagePreviewModalAtom } from "../../components/ImagePreviewModal/imagePreviewModalAtom"
import { videoPreviewModalAtom } from "../../components/VideoPreviewModal/videoPreviewModalAtom"
import { FileExplorerModal } from "./FileExplorerModal"

const mockListing = (
  entries: Array<{
    name: string
    isFile: boolean
    isDirectory: boolean
  }>,
  separator = "/",
) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((url) => {
      const urlStr = String(url)
      if (urlStr.includes("/files/list")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              separator,
              entries: entries.map((entry) => ({
                ...entry,
                size: 1000,
                duration: null,
                mtime: null,
              })),
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(
        new Response(JSON.stringify({ mode: "trash" }), {
          status: 200,
        }),
      )
    })

const renderWithStore = (
  store: ReturnType<typeof createStore>,
) =>
  render(
    <Provider store={store}>
      <FileExplorerModal />
    </Provider>,
  )

describe("FileExplorerModal", () => {
  test("renders nothing when fileExplorerAtom is null", () => {
    const store = createStore()
    renderWithStore(store)
    expect(screen.queryByText(/Loading/i)).toBeNull()
  })

  test("shows loading state when opened", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) => {
        const urlStr = String(url)
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                entries: [],
                separator: "/",
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(JSON.stringify({ mode: "browse" }), {
            status: 200,
          }),
        )
      })
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    expect(
      await screen.findByText("Folder is empty."),
    ).toBeInTheDocument()
    fetchSpy.mockRestore()
  })

  test("renders entries returned by the server", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) => {
        const urlStr = String(url)
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                separator: "/",
                entries: [
                  {
                    name: "Movie.mkv",
                    isFile: true,
                    isDirectory: false,
                    size: 10_000_000,
                    duration: "1:48:30",
                    mtime: "2024-01-15T10:00:00Z",
                  },
                ],
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(JSON.stringify({ mode: "trash" }), {
            status: 200,
          }),
        )
      })

    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    expect(
      await screen.findByText(/Movie\.mkv/),
    ).toBeInTheDocument()
    fetchSpy.mockRestore()
  })

  test("closes when ✕ is clicked", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) => {
        const urlStr = String(url)
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                entries: [],
                separator: "/",
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(JSON.stringify({ mode: "browse" }), {
            status: 200,
          }),
        )
      })
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText("Folder is empty.")
    await userEvent.click(screen.getByTitle("Close"))
    expect(store.get(fileExplorerAtom)).toBeNull()
    fetchSpy.mockRestore()
  })

  test("shows PICKER badge and Use this folder button in picker mode", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({ entries: [], separator: "/" }),
          { status: 200 },
        ),
      )
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: () => {},
    })
    renderWithStore(store)
    expect(
      await screen.findByText("PICKER"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", {
        name: /Use this folder/i,
      }),
    ).toBeInTheDocument()
    fetchSpy.mockRestore()
  })

  test("shows Delete selected footer in picker mode and triggers DELETE /files", async () => {
    const deleteCalls: Array<{
      method: string
      body: unknown
    }> = []
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url, init) => {
        const urlStr = String(url)
        const method = (init?.method ?? "GET").toUpperCase()
        if (
          urlStr.endsWith("/files") &&
          method === "DELETE"
        ) {
          deleteCalls.push({
            method,
            body: init?.body
              ? JSON.parse(String(init.body))
              : null,
          })
          return Promise.resolve(
            new Response(
              JSON.stringify({
                results: [
                  {
                    path: "/movies/Movie.mkv",
                    isOk: true,
                  },
                ],
              }),
              { status: 200 },
            ),
          )
        }
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                separator: "/",
                entries: [
                  {
                    name: "Movie.mkv",
                    isFile: true,
                    isDirectory: false,
                    size: 1000,
                    duration: null,
                    mtime: null,
                  },
                ],
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({ mode: "permanent" }),
            { status: 200 },
          ),
        )
      })
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValue(true)
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: () => {},
    })
    renderWithStore(store)
    const row = await screen.findByText(/Movie\.mkv/)
    expect(row).toBeVisible()
    const deleteBtn = screen.getByRole("button", {
      name: /Delete selected/i,
    })
    expect(deleteBtn).toBeVisible()
    expect(deleteBtn).toBeDisabled()
    await userEvent.click(
      screen.getByTitle("Select all files"),
    )
    expect(deleteBtn).not.toBeDisabled()
    await userEvent.click(deleteBtn)
    expect(confirmSpy).toHaveBeenCalled()
    expect(deleteCalls).toHaveLength(1)
    expect(deleteCalls[0]?.body).toEqual({
      paths: ["/movies/Movie.mkv"],
    })
    fetchSpy.mockRestore()
    confirmSpy.mockRestore()
  })

  test("a directory row is now selectable and deletable", async () => {
    const deleteCalls: Array<{ body: unknown }> = []
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url, init) => {
        const urlStr = String(url)
        const method = (init?.method ?? "GET").toUpperCase()
        if (
          urlStr.endsWith("/files") &&
          method === "DELETE"
        ) {
          deleteCalls.push({
            body: init?.body
              ? JSON.parse(String(init.body))
              : null,
          })
          return Promise.resolve(
            new Response(
              JSON.stringify({
                results: [
                  {
                    path: "/movies/UNNAMED-FEATURES",
                    isOk: true,
                  },
                ],
              }),
              { status: 200 },
            ),
          )
        }
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                separator: "/",
                entries: [
                  {
                    name: "UNNAMED-FEATURES",
                    isFile: false,
                    isDirectory: true,
                    size: 0,
                    duration: null,
                    mtime: null,
                  },
                ],
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({ mode: "permanent" }),
            { status: 200 },
          ),
        )
      })
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValue(true)
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText(/UNNAMED-FEATURES/)
    // The directory row's checkbox must be enabled (the old UI disabled it).
    const checkbox = screen.getByRole("checkbox", {
      name: /Select this folder/i,
    })
    expect(checkbox).not.toBeDisabled()
    await userEvent.click(checkbox)
    const deleteBtn = screen.getByRole("button", {
      name: /Delete selected/i,
    })
    expect(deleteBtn).not.toBeDisabled()
    await userEvent.click(deleteBtn)
    expect(deleteCalls).toHaveLength(1)
    expect(deleteCalls[0]?.body).toEqual({
      paths: ["/movies/UNNAMED-FEATURES"],
    })
    fetchSpy.mockRestore()
    confirmSpy.mockRestore()
  })

  test("breadcrumb for /media/Anime has no double slash", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) => {
        const urlStr = String(url)
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                entries: [],
                separator: "/",
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(JSON.stringify({ mode: "trash" }), {
            status: 200,
          }),
        )
      })
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/media/Anime",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText("Folder is empty.")
    expect(screen.queryByText("//")).toBeNull()
    expect(
      screen.getByRole("button", { name: "/" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "media" }),
    ).toBeInTheDocument()
    fetchSpy.mockRestore()
  })

  test("clicking an image row (cover.jpg) sets imagePreviewModalAtom and leaves audio/video atoms untouched", async () => {
    const fetchSpy = mockListing([
      {
        name: "cover.jpg",
        isFile: true,
        isDirectory: false,
      },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/music/Album",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    const row = await screen.findByRole("button", {
      name: /cover\.jpg/,
    })
    await userEvent.click(row)
    expect(store.get(imagePreviewModalAtom)).toStrictEqual({
      path: "/music/Album/cover.jpg",
    })
    expect(store.get(audioPreviewModalAtom)).toBeNull()
    expect(store.get(videoPreviewModalAtom)).toBeNull()
    fetchSpy.mockRestore()
  })

  test("clicking an audio row (.flac) sets audioPreviewModalAtom and leaves image/video atoms untouched", async () => {
    const fetchSpy = mockListing([
      {
        name: "01 Primal Planet.flac",
        isFile: true,
        isDirectory: false,
      },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/music/Album",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    const row = await screen.findByRole("button", {
      name: /01 Primal Planet\.flac/,
    })
    await userEvent.click(row)
    expect(store.get(audioPreviewModalAtom)).toStrictEqual({
      path: "/music/Album/01 Primal Planet.flac",
    })
    expect(store.get(imagePreviewModalAtom)).toBeNull()
    expect(store.get(videoPreviewModalAtom)).toBeNull()
    fetchSpy.mockRestore()
  })

  test("clicking a video row (.mkv) still sets videoPreviewModalAtom (regression guard)", async () => {
    const fetchSpy = mockListing([
      {
        name: "movie.mkv",
        isFile: true,
        isDirectory: false,
      },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    const row = await screen.findByRole("button", {
      name: /movie\.mkv/,
    })
    await userEvent.click(row)
    expect(store.get(videoPreviewModalAtom)).toStrictEqual({
      path: "/movies/movie.mkv",
    })
    expect(store.get(audioPreviewModalAtom)).toBeNull()
    expect(store.get(imagePreviewModalAtom)).toBeNull()
    fetchSpy.mockRestore()
  })

  test("icon column shows Lucide file-kind icons for audio/image/video/other rows", async () => {
    const fetchSpy = mockListing([
      {
        name: "song.flac",
        isFile: true,
        isDirectory: false,
      },
      {
        name: "cover.jpg",
        isFile: true,
        isDirectory: false,
      },
      {
        name: "movie.mkv",
        isFile: true,
        isDirectory: false,
      },
      {
        name: "notes.txt",
        isFile: true,
        isDirectory: false,
      },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/mixed",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    const audioRow = (
      await screen.findByText("song.flac")
    ).closest("tr")
    expect(
      audioRow?.querySelector('[data-file-kind="audio"]'),
    ).toBeTruthy()
    const imageRow = screen
      .getByText("cover.jpg")
      .closest("tr")
    expect(
      imageRow?.querySelector('[data-file-kind="image"]'),
    ).toBeTruthy()
    const videoRow = screen
      .getByText("movie.mkv")
      .closest("tr")
    expect(
      videoRow?.querySelector('[data-file-kind="video"]'),
    ).toBeTruthy()
    const fileRow = screen
      .getByText("notes.txt")
      .closest("tr")
    expect(
      fileRow?.querySelector('[data-file-kind="file"]'),
    ).toBeTruthy()
    fetchSpy.mockRestore()
  })

  test("breadcrumb for G:\\Anime renders drive letter and folder", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) => {
        const urlStr = String(url)
        if (urlStr.includes("/files/list")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                entries: [],
                separator: "\\",
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(
          new Response(JSON.stringify({ mode: "trash" }), {
            status: 200,
          }),
        )
      })
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "G:\\Anime",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText("Folder is empty.")
    expect(
      screen.getByRole("button", { name: "G:" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Anime")).toBeInTheDocument()
    fetchSpy.mockRestore()
  })
  // ─── Sortable headers (charcuterie M6b) ──────────────────────────────────
  //
  // `aria-sort` existed nowhere in this repo before this. The direction was
  // rendered as `{sortDirection === "asc" ? "▲" : "▼"}` — a character a
  // screen reader announces as "black up-pointing triangle" if the font has
  // it, and this sandbox's headless Chromium does not, so it measured blank
  // in a screenshot too. axe has no rule for a missing `aria-sort`, because
  // a table without one is simply not sorted as far as the accessibility
  // tree knows. These tests are the gate that did not exist.

  test("every sortable column announces a sort state, and the unsorted ones say `none`", async () => {
    mockListing([
      { name: "b.mkv", isDirectory: false, isFile: true },
      { name: "a.mkv", isDirectory: false, isFile: true },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText(/a\.mkv/)

    // `none`, not absent. An ABSENT `aria-sort` means "this column is not
    // sortable", so a table that omits it on the unsorted columns tells a
    // screen-reader user the other three cannot be sorted at all.
    const columnNames = [
      "Name",
      "Duration",
      "Size",
      "Modified",
    ]

    columnNames.forEach((columnName) => {
      expect(
        screen.getByRole("columnheader", {
          name: columnName,
        }),
      ).toHaveAttribute("aria-sort", "none")
    })
  })

  test("sorting a column moves aria-sort to it and cycles direction", async () => {
    const user = userEvent.setup()
    mockListing([
      { name: "b.mkv", isDirectory: false, isFile: true },
      { name: "a.mkv", isDirectory: false, isFile: true },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText(/a\.mkv/)

    // The click target is a `<button>` inside the `<th>` — the header used
    // to be a bare `<th onClick>`, which no keyboard could reach.
    await user.click(
      screen.getByRole("button", { name: "Name" }),
    )

    expect(
      screen.getByRole("columnheader", { name: "Name" }),
    ).toHaveAttribute("aria-sort", "ascending")
    expect(
      screen.getByRole("columnheader", { name: "Size" }),
    ).toHaveAttribute("aria-sort", "none")

    await user.click(
      screen.getByRole("button", { name: "Name" }),
    )

    expect(
      screen.getByRole("columnheader", { name: "Name" }),
    ).toHaveAttribute("aria-sort", "descending")
  })

  test("the column's name does not change when it is sorted", async () => {
    const user = userEvent.setup()
    mockListing([
      { name: "a.mkv", isDirectory: false, isFile: true },
    ])
    const store = createStore()
    store.set(fileExplorerAtom, {
      path: "/movies",
      pickerOnSelect: null,
    })
    renderWithStore(store)
    await screen.findByText(/a\.mkv/)

    await user.click(
      screen.getByRole("button", { name: "Size" }),
    )

    // Appending the state to the name — "Size, sorted ascending" — is the
    // tempting version and duplicates what `aria-sort` already says, so the
    // column is announced twice and this query stops matching the moment
    // anybody sorts it.
    expect(
      screen.getByRole("columnheader", { name: "Size" }),
    ).toBeVisible()
  })
})

import { join } from "node:path"
import { createViewportInstances } from "@charcuterie/vitest-config"

/*
 * The four shared browser windows, each with its OWN failure-screenshot
 * directory: `__screenshots__/<instance>/<test path>/<test name>-1.png`.
 *
 * Vitest's default path holds the test file and the test name but not
 * the window, so a test that fails in all four windows writes ONE file
 * four times at once. Vitest then copies that file into
 * `.vitest-attachments/`, and a copy whose source another window
 * truncates part-way never ends: libuv's `uv_fs_copyfile` keeps asking
 * for the bytes the file had when the copy began, reads zero bytes past
 * the new end, and loops at 100% CPU. The run then never finishes
 * (libuv/libuv#5429). A path per window removes the shared file, and
 * keeps every window's picture instead of the last one written.
 *
 * Vitest resolves a top-level `screenshotDirectory` against the project
 * root but uses an instance's as given, so this one is absolute.
 *
 * Vitest 5.1.2 puts the project name in the path itself
 * (vitest-dev/vitest#12042); this helper can go with the move to it.
 * Skip 5.0 through 5.1.1: they save failure screenshots under
 * `attachmentsDir`, ignore `screenshotDirectory`, and share one path
 * again, while the test beside this file would still pass.
 */
export const createWindowInstances = (project: string) =>
  createViewportInstances({ project }).map((instance) => ({
    ...instance,
    screenshotDirectory: join(
      import.meta.dirname,
      "__screenshots__",
      instance.name,
    ),
  }))

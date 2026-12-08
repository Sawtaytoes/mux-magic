import { render, screen } from "@testing-library/react"
import { expect, inject, test } from "vitest"
import { commands, page } from "vitest/browser"

// Not a visual test: it never compares pictures. It reads where this
// window saves a screenshot, which is the path a failure screenshot
// uses, because four windows sharing one path can hang the whole run.
// See `screenshotsDirectory` in `vitest.config.ts`.
//
// ⚠️ This test cannot catch Vitest 5.0 through 5.1.1. Those versions
// save failure screenshots under `attachmentsDir` and ignore
// `screenshotDirectory`, so the windows share one path again while
// `page.screenshot()` still lands in each window's folder and this test
// stays green. Skip those versions; 5.1.2 names the project in the path.
test("each window saves screenshots in its own directory", async () => {
  render(<p>window screenshot path</p>)
  await expect
    .element(screen.getByText("window screenshot path"))
    .toBeVisible()

  const screenshotPath = await page.screenshot()
  await commands.removeFile(screenshotPath)

  const pathSegments = screenshotPath.split(/[/\\]/)
  expect(
    pathSegments.at(
      pathSegments.indexOf("__screenshots__") + 1,
    ),
  ).toBe(`web-${inject("viewport")}`)
})

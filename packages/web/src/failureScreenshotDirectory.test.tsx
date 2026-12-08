import { render, screen } from "@testing-library/react"
import { expect, inject, test } from "vitest"
import { commands, page } from "vitest/browser"

// Not a visual test: it never compares pictures. It reads where this
// window saves a screenshot, which is the path a failure screenshot
// uses, because four windows sharing one path can hang the whole run.
// See `screenshotsDirectory` in `vitest.config.ts`.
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

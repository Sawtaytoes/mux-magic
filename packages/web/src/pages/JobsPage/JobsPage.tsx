import { UnstyledLink } from "@charcuterie/ui"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Workflow,
} from "lucide-react"

import { JobStatusFilter } from "../../components/JobStatusFilter/JobStatusFilter"
import { StatusBar } from "../../components/StatusBar/StatusBar"
import { usePageTitle } from "../../hooks/usePageTitle"
import { useSseStream } from "../../hooks/useSseStream"

import { JobsList } from "../JobsList/JobsList"

/**
 * The page is no longer capped at `max-w-3xl`.
 *
 * That cap was the reason the jobs view could only ever be a stack
 * of full-width rows: `AdaptiveGrid` widens the content as it takes
 * columns, and a fixed outer cap makes that impossible — it would
 * have divided one narrow column into narrower ones instead. The
 * cap the page has now comes from the grid, and moves with it (one
 * column stays at a reading measure; four earns 140rem).
 */
export const JobsPage = () => {
  usePageTitle("Jobs")
  useSseStream()

  return (
    <main className="px-4 py-6 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="flex flex-wrap items-center gap-3 text-xl font-semibold">
          <UnstyledLink
            href="/"
            className="inline-flex items-center gap-1 text-sm font-normal text-content-secondary hover:text-content-secondary"
          >
            <ArrowLeft
              aria-hidden="true"
              className="size-3.5"
            />
            <span>Tools</span>
          </UnstyledLink>
          <span>Jobs</span>
          <UnstyledLink
            href="/builder"
            className="inline-flex items-center gap-1 text-sm font-normal text-intent-accent-content hover:text-intent-accent-content"
          >
            <Workflow
              aria-hidden="true"
              className="size-3.5"
            />
            <span>Sequence Builder</span>
            <ArrowUpRight
              aria-hidden="true"
              className="size-3"
            />
          </UnstyledLink>
          <UnstyledLink
            href="/errors"
            className="inline-flex items-center gap-1 text-sm font-normal text-content-secondary hover:text-content-secondary"
          >
            <AlertTriangle
              aria-hidden="true"
              className="size-3.5"
            />
            <span>Errors</span>
            <ArrowUpRight
              aria-hidden="true"
              className="size-3"
            />
          </UnstyledLink>
        </h1>
        <StatusBar />
      </div>
      <JobStatusFilter />
      <JobsList />
    </main>
  )
}

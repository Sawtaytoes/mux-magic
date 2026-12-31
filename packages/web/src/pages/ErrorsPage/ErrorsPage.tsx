import { UnstyledLink } from "@charcuterie/ui"
import {
  ArrowLeft,
  ArrowUpRight,
  Workflow,
} from "lucide-react"

import { ErrorsPanel } from "../../components/ErrorsPanel/ErrorsPanel"
import { usePageTitle } from "../../hooks/usePageTitle"

export const ErrorsPage = () => {
  usePageTitle("Errors")

  return (
    <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <UnstyledLink
            href="/jobs"
            className="inline-flex items-center gap-1 text-sm text-intent-accent-content hover:text-intent-accent-content"
          >
            <ArrowLeft
              aria-hidden="true"
              className="size-3.5 shrink-0"
            />
            Jobs
          </UnstyledLink>
          <UnstyledLink
            href="/builder"
            className="inline-flex items-center gap-1 text-sm text-intent-accent-content hover:text-intent-accent-content"
          >
            <Workflow
              aria-hidden="true"
              className="size-3.5 shrink-0"
            />
            Sequence Builder
            <ArrowUpRight
              aria-hidden="true"
              className="size-3.5 shrink-0"
            />
          </UnstyledLink>
        </div>
      </div>
      <ErrorsPanel />
    </main>
  )
}

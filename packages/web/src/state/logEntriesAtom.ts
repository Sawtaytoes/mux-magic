import { atom, type PrimitiveAtom } from "jotai"

// eslint-disable-next-line no-restricted-syntax -- Jotai atom helper type; not an API shape
export type LogEntry = { key: string; line: string }

// One atom per job, so a new line re-renders only that job's log views.
// A single `Map` of every job's lines re-rendered every mounted log view on
// every line from any job, and copied the map to append each one.
const logEntriesAtomsByJobId = new Map<
  string,
  PrimitiveAtom<LogEntry[]>
>()

export const getLogEntriesAtom = (jobId: string) => {
  const existingAtom = logEntriesAtomsByJobId.get(jobId)

  if (existingAtom) {
    return existingAtom
  }

  const logEntriesAtom = atom<LogEntry[]>([])
  logEntriesAtomsByJobId.set(jobId, logEntriesAtom)
  return logEntriesAtom
}

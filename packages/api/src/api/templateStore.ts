import {
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises"
import { dirname } from "node:path"

// File-backed CRUD for saved sequence templates. The flat JSON file at
// `templateStore.filePath` is the source of truth; everything is read
// from disk per operation (the file is small — flat list of templates,
// each carrying short YAML text — so a 50-template store is still well
// under 1 MB). No in-memory cache, no invalidation, no sqlite.
//
// Multi-process is out of scope: the per-instance write serializer
// prevents intra-process write interleaving, but a second server pointed
// at the same APP_DATA_DIR would race. APP_DATA_DIR is overridable via
// env so e2e workers can each point at their own tmpdir.

export type StoredTemplate = {
  id: string
  name: string
  description?: string
  yaml: string
  createdAt: string
  updatedAt: string
}

export type TemplateListItem = {
  id: string
  name: string
  description?: string
  updatedAt: string
}

export type TemplatesFile = {
  version: 1
  templates: StoredTemplate[]
}

export type TemplateStore = {
  listTemplates: () => Promise<TemplateListItem[]>
  getTemplate: (
    id: string,
  ) => Promise<StoredTemplate | null>
  createTemplate: (input: {
    name: string
    description?: string
    yaml: string
  }) => Promise<StoredTemplate>
  updateTemplate: (
    id: string,
    changes: {
      name?: string
      description?: string
      yaml?: string
    },
  ) => Promise<StoredTemplate | null>
  deleteTemplate: (id: string) => Promise<boolean>
}

// ─── Slug helpers ─────────────────────────────────────────────────────────────

// Combining-diacritic block U+0300..U+036F; built via RegExp constructor
// so the file stays ASCII-safe on Windows toolchains that misread direct
// non-BMP literals.
const COMBINING_DIACRITICS = /[\u0300-\u036f]/g

const slugifyName = (name: string) => {
  const stripped = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(COMBINING_DIACRITICS, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return stripped.length > 0 ? stripped : "template"
}

const findUniqueSlug = (
  base: string,
  isTaken: (candidate: string) => boolean,
  attempt = 1,
): string => {
  const candidate =
    attempt === 1 ? base : `${base}-${attempt}`
  return isTaken(candidate)
    ? findUniqueSlug(base, isTaken, attempt + 1)
    : candidate
}

// ─── Write serializer (per-instance) ─────────────────────────────────────────

// Holds the tail of the in-flight write chain. Mutating `tail` on the
// captured object — rather than reassigning a `let` — keeps us inside the
// repo's "no `let` reassignment" rule while preserving the canonical
// Promise-chain mutex pattern.
const createWriteSerializer = () => {
  const state: { tail: Promise<void> } = {
    tail: Promise.resolve(),
  }
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const next = state.tail.then(operation, operation)
    state.tail = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }
}

// ─── Disk IO ─────────────────────────────────────────────────────────────────

// Only a missing file means "no templates yet". Every other failure —
// unparseable JSON, a shape this build does not understand (including a
// future `version`), or a read error other than ENOENT (EACCES, EIO,
// EISDIR, a flaky network mount) — throws. Returning an empty list here
// would let the next create/update/delete write that empty list over
// every saved template, so one bad read would wipe the library. The
// file is left untouched for the owner to repair; the global API error
// handler surfaces this message in the 500 body.
const throwUnreadableFileError = ({
  filePath,
  reason,
  cause,
}: {
  filePath: string
  reason: string
  cause?: unknown
}) => {
  throw new Error(
    `Saved templates file ${filePath} ${reason}. It was left unchanged so no saved templates are lost; repair or move it aside, then retry.`,
    cause === undefined ? undefined : { cause },
  )
}

const isMissingFileError = (error: unknown) =>
  (error as NodeJS.ErrnoException | null)?.code === "ENOENT"

const describeReadError = (error: unknown) =>
  (error as NodeJS.ErrnoException | null)?.code ??
  (error instanceof Error ? error.message : String(error))

const isTemplatesFile = (
  value: unknown,
): value is TemplatesFile =>
  typeof value === "object" &&
  value !== null &&
  (value as Partial<TemplatesFile>).version === 1 &&
  Array.isArray((value as Partial<TemplatesFile>).templates)

// Resolves `null` only for a missing file.
const readRawTemplatesFile = (filePath: string) =>
  readFile(filePath, "utf8").catch((error: unknown) =>
    isMissingFileError(error)
      ? null
      : throwUnreadableFileError({
          filePath,
          reason: `could not be read (${describeReadError(error)})`,
          cause: error,
        }),
  )

const parseTemplatesFile = ({
  filePath,
  raw,
}: {
  filePath: string
  raw: string
}) =>
  Promise.resolve(raw)
    .then((text) => JSON.parse(text) as unknown)
    .catch((error: unknown) =>
      throwUnreadableFileError({
        filePath,
        reason: "is not valid JSON",
        cause: error,
      }),
    )
    .then((parsed) =>
      isTemplatesFile(parsed)
        ? {
            version: 1 as const,
            templates: parsed.templates,
          }
        : throwUnreadableFileError({
            filePath,
            reason:
              'is not in the expected format ({ "version": 1, "templates": [...] })',
          }),
    )

const readTemplatesFile = (filePath: string) =>
  readRawTemplatesFile(filePath).then((raw) =>
    raw === null
      ? {
          version: 1 as const,
          templates: [] as StoredTemplate[],
        }
      : parseTemplatesFile({ filePath, raw }),
  )

// Write-then-rename for atomic replacement. The temp file uses a fixed
// `.tmp` suffix on the target path so a crashed process leaves at most
// one detritus file — easy to spot, easy to clean up. We don't bother
// with cross-volume rename handling because APP_DATA_DIR and its temp
// sibling are always on the same filesystem by construction.
const writeTemplatesFile = async (
  filePath: string,
  data: TemplatesFile,
) => {
  const parentDir = dirname(filePath)
  await mkdir(parentDir, { recursive: true })
  const tempPath = `${filePath}.tmp`
  const serialized = JSON.stringify(data, null, 2)
  await writeFile(tempPath, serialized, "utf8")
  await rename(tempPath, filePath)
}

// ─── Public factory ──────────────────────────────────────────────────────────

export const createTemplateStore = ({
  filePath,
}: {
  filePath: string
}): TemplateStore => {
  const serializeWrite = createWriteSerializer()

  const toListItem = (
    template: StoredTemplate,
  ): TemplateListItem => ({
    id: template.id,
    name: template.name,
    ...(template.description !== undefined
      ? { description: template.description }
      : {}),
    updatedAt: template.updatedAt,
  })

  const listTemplates = async (): Promise<
    TemplateListItem[]
  > => {
    const file = await readTemplatesFile(filePath)
    return file.templates.map(toListItem)
  }

  const getTemplate = async (
    id: string,
  ): Promise<StoredTemplate | null> => {
    const file = await readTemplatesFile(filePath)
    return (
      file.templates.find((tpl) => tpl.id === id) ?? null
    )
  }

  const createTemplate = async (input: {
    name: string
    description?: string
    yaml: string
  }): Promise<StoredTemplate> =>
    serializeWrite(async () => {
      const file = await readTemplatesFile(filePath)
      const existingIds = new Set(
        file.templates.map((tpl) => tpl.id),
      )
      const id = findUniqueSlug(
        slugifyName(input.name),
        (candidate) => existingIds.has(candidate),
      )
      const now = new Date().toISOString()
      const created: StoredTemplate = {
        id,
        name: input.name,
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        yaml: input.yaml,
        createdAt: now,
        updatedAt: now,
      }
      const next: TemplatesFile = {
        version: 1,
        templates: file.templates.concat(created),
      }
      await writeTemplatesFile(filePath, next)
      return created
    })

  const updateTemplate = async (
    id: string,
    changes: {
      name?: string
      description?: string
      yaml?: string
    },
  ): Promise<StoredTemplate | null> =>
    serializeWrite(async () => {
      const file = await readTemplatesFile(filePath)
      const existing = file.templates.find(
        (tpl) => tpl.id === id,
      )
      if (!existing) return null
      const merged: StoredTemplate = {
        ...existing,
        ...(changes.name !== undefined
          ? { name: changes.name }
          : {}),
        ...(changes.description !== undefined
          ? { description: changes.description }
          : {}),
        ...(changes.yaml !== undefined
          ? { yaml: changes.yaml }
          : {}),
        updatedAt: new Date().toISOString(),
      }
      const next: TemplatesFile = {
        version: 1,
        templates: file.templates.map((tpl) =>
          tpl.id === id ? merged : tpl,
        ),
      }
      await writeTemplatesFile(filePath, next)
      return merged
    })

  const deleteTemplate = async (id: string) =>
    serializeWrite(async () => {
      const file = await readTemplatesFile(filePath)
      const hasMatch = file.templates.some(
        (tpl) => tpl.id === id,
      )
      if (!hasMatch) return false
      const next: TemplatesFile = {
        version: 1,
        templates: file.templates.filter(
          (tpl) => tpl.id !== id,
        ),
      }
      await writeTemplatesFile(filePath, next)
      return true
    })

  return {
    listTemplates,
    getTemplate,
    createTemplate,
    updateTemplate,
    deleteTemplate,
  }
}

// Test-only exports for the pure helpers. Kept in a single namespace
// so production callers see one surface; tests reach into __testing.
export const __testing = {
  slugifyName,
  findUniqueSlug,
}

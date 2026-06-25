import { and, asc, eq } from "drizzle-orm"
import { db } from "@/db"
import type { ReferenceFormat } from "@/db/schema/app"
import { projects, sections } from "@/db/schema/app"
import {
  type FormattedBibEntry,
  formatReferences,
} from "@/server/citation/engine"
import { getProjectReferences } from "@/server/references-repo"
import type { ExportDoc, ExportSection, PmNode } from "./model"

/**
 * Export document builder (PRD §5.5, M5). Assembles the `ExportDoc` every
 * renderer (Markdown / DOCX / printable-HTML→PDF) builds from: a project's
 * section tree flattened into document order, plus — for research projects —
 * the in-text citations and bibliography resolved through citeproc in the
 * project's style.
 *
 * Server-only: it touches the db and the citeproc engine, so it must never be
 * imported from a client module (same rule as `references-repo`). The pure
 * types + helpers live in `./model` so renderers stay db-free.
 */

export type { ExportDoc, ExportSection, PmNode } from "./model"
export { citationText, exportFilename } from "./model"

type SectionRow = {
  id: string
  parentId: string | null
  order: number
  title: string | null
  content: unknown
}

/**
 * Build the export model for a project. Asserts ownership (AGENTS hard rule #2)
 * and, for research projects, resolves every in-text citation + the bibliography
 * through citeproc — numeric styles (IEEE/Vancouver) are numbered by the order
 * citations first appear in the document, which is what `formatReferences`
 * assigns from the order of the items it's given.
 */
export async function buildExportDoc(
  projectId: string,
  userId: string
): Promise<ExportDoc> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
  if (!project) throw new Error("Project not found")

  const rows = await db
    .select({
      id: sections.id,
      parentId: sections.parentId,
      order: sections.order,
      title: sections.title,
      content: sections.content,
    })
    .from(sections)
    .where(eq(sections.projectId, projectId))
    .orderBy(asc(sections.order))

  const ordered = flattenTree(rows)

  let bibliography: FormattedBibEntry[] = []
  let inText: Record<string, string> = {}

  if (project.type === "research") {
    const resolved = await resolveCitations(projectId, ordered)
    bibliography = resolved.bibliography
    inText = resolved.inText
  }

  return {
    projectId,
    title: project.title,
    type: project.type,
    format: project.referenceFormat,
    sections: ordered,
    bibliography,
    inText,
    generatedAt: new Date(),
  }
}

/**
 * Depth-first flatten of the section tree into document order, tagging each node
 * with its nesting depth. `parentId` is a plain column (no FK), so children are
 * grouped in app code and sorted by `order` (rows already arrive order-sorted).
 */
function flattenTree(rows: SectionRow[]): ExportSection[] {
  const childrenOf = new Map<string | null, SectionRow[]>()
  for (const row of rows) {
    const key = row.parentId
    const list = childrenOf.get(key) ?? []
    list.push(row)
    childrenOf.set(key, list)
  }

  const out: ExportSection[] = []
  const visit = (parentId: string | null, depth: number) => {
    const children = childrenOf.get(parentId) ?? []
    for (const child of children) {
      out.push({
        id: child.id,
        title: child.title,
        depth,
        content: (child.content as PmNode | null) ?? null,
      })
      visit(child.id, depth + 1)
    }
  }
  visit(null, 0)
  return out
}

/**
 * Collect citation keys in the order they first appear across the document, then
 * format that set through citeproc in the project's style. Cited-first ordering
 * makes numeric styles number citations 1..n by appearance. If the document has
 * no inline citations, fall back to all project references so a research project
 * with a reference library still exports a bibliography.
 */
async function resolveCitations(
  projectId: string,
  ordered: ExportSection[]
): Promise<{
  bibliography: FormattedBibEntry[]
  inText: Record<string, string>
}> {
  const [project] = await db
    .select({ format: projects.referenceFormat })
    .from(projects)
    .where(eq(projects.id, projectId))
  const format: ReferenceFormat = project?.format ?? "apa"

  const refs = await getProjectReferences(projectId)
  if (refs.length === 0) return { bibliography: [], inText: {} }
  const byKey = new Map(refs.map((r) => [r.citationKey, r]))

  const citedKeys: string[] = []
  const seen = new Set<string>()
  for (const section of ordered) {
    collectCitationKeys(section.content, (key) => {
      if (byKey.has(key) && !seen.has(key)) {
        seen.add(key)
        citedKeys.push(key)
      }
    })
  }

  // Cited works (appearance order) drive the bibliography; if nothing was cited
  // inline, render the whole library in creation order instead.
  const orderedRefs =
    citedKeys.length > 0 ? citedKeys.map((k) => byKey.get(k)!) : refs

  const formatted = formatReferences(
    format,
    orderedRefs.map((r) => r.csl)
  )
  return formatted
}

/** Walk a node tree, invoking `onKey` for every citation node's citation key. */
function collectCitationKeys(
  node: PmNode | null,
  onKey: (key: string) => void
): void {
  if (!node) return
  if (node.type === "citation") {
    const key = node.attrs?.citationKey
    if (typeof key === "string") onKey(key)
    return
  }
  if (node.content)
    for (const child of node.content) collectCitationKeys(child, onKey)
}

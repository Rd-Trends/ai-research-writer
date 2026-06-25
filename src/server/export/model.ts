import type { ProjectType, ReferenceFormat } from "@/db/schema/app"
import type { FormattedBibEntry } from "@/server/citation/engine"

/**
 * Export model types + pure helpers (PRD §5.5, M5). Kept free of any `db`/
 * citeproc import so the renderers (Markdown / DOCX / HTML) and their tests can
 * use them without opening a database connection. `buildExportDoc` (in
 * `document.ts`) is what actually assembles an `ExportDoc` from the database.
 */

/** A minimal ProseMirror/TipTap node, the shape renderers walk. */
export type PmNode = {
  type?: string
  text?: string
  content?: PmNode[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  attrs?: Record<string, unknown>
}

export type ExportSection = {
  id: string
  title: string | null
  /** Nesting depth in the section tree (0 = top-level). */
  depth: number
  content: PmNode | null
}

export type ExportDoc = {
  projectId: string
  title: string
  type: ProjectType
  /** The citation style, for research projects (else null). */
  format: ReferenceFormat | null
  sections: ExportSection[]
  /** Cited works, formatted by citeproc. Empty for non-research projects. */
  bibliography: FormattedBibEntry[]
  /** Formatted in-text citation per citation key (citeproc, project style). */
  inText: Record<string, string>
  generatedAt: Date
}

/**
 * The text a citation node should render to: the citeproc-formatted in-text
 * citation for the project's style, falling back to the node's provisional
 * author-year label when no formatted form is available (non-research projects,
 * or a citation whose reference was deleted).
 */
export function citationText(
  node: PmNode,
  inText: Record<string, string>
): string {
  const attrs = node.attrs ?? {}
  const key = typeof attrs.citationKey === "string" ? attrs.citationKey : null
  if (key && inText[key]) return inText[key]
  return typeof attrs.label === "string" ? attrs.label : "(citation)"
}

/** A filesystem-safe slug for the download filename. */
export function exportFilename(doc: ExportDoc, ext: string): string {
  const slug =
    doc.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "document"
  return `${slug}.${ext}`
}

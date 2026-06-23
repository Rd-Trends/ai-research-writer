import { and, asc, eq } from "drizzle-orm"
import { db } from "@/db"
import type { ReferenceFormat } from "@/db/schema/app"
import { projects, references, resources } from "@/db/schema/app"
import {
  type CslData,
  type CslJson,
  makeCitationKey,
  provisionalInTextLabel,
  resourceMetadataToCsl,
} from "@/lib/csl"
import {
  type FormattedReferences,
  formatReferences,
} from "@/server/citation/engine"

/**
 * Server-only reference helpers (PRD §5.4). Kept out of `@/server/references`
 * (which the client imports for the server functions + query options) so the
 * module-scope `db`/`postgres` and citeproc/CSL imports never leak into the
 * browser bundle — `postgres` throws on load in the browser. Same split as
 * `chat/messages-repo.ts`. Reused by the assistant's reference tools.
 */

/** A reference row with its CSL-JSON re-typed (jsonb is `unknown` over RPC). */
export type ReferenceRow = {
  id: string
  projectId: string
  resourceId: string | null
  citationKey: string
  csl: CslJson
  /** Provisional author-year label for the editor chip (not the final cite). */
  label: string
}

/** All references for a project, oldest first (stable for numeric numbering). */
export async function getProjectReferences(
  projectId: string
): Promise<ReferenceRow[]> {
  const rows = await db
    .select()
    .from(references)
    .where(eq(references.projectId, projectId))
    .orderBy(asc(references.createdAt))
  return rows.map((r) => {
    const csl = r.cslJson as CslJson
    return {
      id: r.id,
      projectId: r.projectId,
      resourceId: r.resourceId,
      citationKey: r.citationKey,
      csl,
      label: provisionalInTextLabel(csl),
    }
  })
}

/** Generate a citation key unique within the project (suffixing a/b/c…). */
async function uniqueCitationKey(
  projectId: string,
  base: string
): Promise<string> {
  const existing = await db
    .select({ key: references.citationKey })
    .from(references)
    .where(eq(references.projectId, projectId))
  const taken = new Set(existing.map((e) => e.key))
  if (!taken.has(base)) return base
  for (let i = 0; ; i++) {
    const candidate = `${base}${String.fromCharCode(97 + (i % 26))}`
    if (!taken.has(candidate)) return candidate
  }
}

/**
 * Create a reference from a resource's extracted metadata and/or an explicit
 * CSL-JSON patch. `resourceId` (when given) must belong to `projectId`. Returns
 * the stored row. The caller is responsible for project access (the server fn
 * and the chat route both verify ownership first).
 */
export async function createReference(opts: {
  projectId: string
  resourceId?: string | null
  csl?: Partial<CslJson> | null
}): Promise<ReferenceRow> {
  let base: CslData | null = null

  if (opts.resourceId) {
    const [resource] = await db
      .select()
      .from(resources)
      .where(
        and(
          eq(resources.id, opts.resourceId),
          eq(resources.projectId, opts.projectId)
        )
      )
    if (!resource) throw new Error("Source not found in this project")
    base = resourceMetadataToCsl({
      metadata: resource.metadata,
      fallbackTitle: resource.title,
      resourceType: resource.type,
      sourceUrl: resource.sourceUrl,
    })
  }

  // Merge the explicit patch over the resource-derived base (or use it alone).
  const merged: CslData = {
    type: "document",
    title: "Untitled reference",
    ...(base ?? {}),
    ...(opts.csl ?? {}),
  } as CslData

  if (!merged.title?.trim()) merged.title = "Untitled reference"

  const citationKey = await uniqueCitationKey(
    opts.projectId,
    makeCitationKey(merged)
  )
  // The CSL `id` is the citation key — that's the handle citeproc cites by.
  const csl: CslJson = { ...merged, id: citationKey } as CslJson

  const [row] = await db
    .insert(references)
    .values({
      projectId: opts.projectId,
      resourceId: opts.resourceId ?? null,
      citationKey,
      cslJson: csl,
    })
    .returning()

  return {
    id: row.id,
    projectId: row.projectId,
    resourceId: row.resourceId,
    citationKey: row.citationKey,
    csl,
    label: provisionalInTextLabel(csl),
  }
}

export type RenderedBibliography = {
  format: ReferenceFormat
  references: ReferenceRow[]
} & FormattedReferences

/** Render a project's references through citeproc in its selected style. */
export async function renderProjectBibliography(
  projectId: string
): Promise<RenderedBibliography> {
  const [project] = await db
    .select({ format: projects.referenceFormat })
    .from(projects)
    .where(eq(projects.id, projectId))
  // Research projects always have a format; default to APA for any other type
  // that opts into references.
  const format: ReferenceFormat = project?.format ?? "apa"
  const refs = await getProjectReferences(projectId)
  const formatted = formatReferences(
    format,
    refs.map((r) => r.csl)
  )
  return { format, references: refs, ...formatted }
}

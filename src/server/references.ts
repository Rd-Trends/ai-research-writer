import { createServerFn } from "@tanstack/react-start"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { projects, references } from "@/db/schema/app"
import { authedMiddleware } from "@/lib/auth-middleware"
import type { CslJson } from "@/lib/csl"
import {
  createReference,
  getProjectReferences,
  renderProjectBibliography,
} from "@/server/references-repo"

/**
 * Reference management server functions (PRD §5.4) — auth + project-ownership
 * scoping (AGENTS hard rule #2). The `db`/citeproc work lives in the server-only
 * `references-repo` so it never reaches the browser bundle; this module is what
 * the client imports (via `queries.ts`).
 */

export type { ReferenceRow } from "@/server/references-repo"

// JSON-safe projection to cross the Start RPC boundary (jsonb carries `unknown`,
// which the validator rejects — same trick as sections/messages).
type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue }
type JsonReferenceRow = {
  id: string
  projectId: string
  resourceId: string | null
  citationKey: string
  csl: JsonValue
  label: string
}

/** Assert the project is owned by the user (used inside handlers). */
async function assertProjectOwned(projectId: string, userId: string) {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
  if (!project) throw new Error("Project not found")
}

export const listReferences = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }): Promise<JsonReferenceRow[]> => {
    await assertProjectOwned(data.projectId, context.user.id)
    return getProjectReferences(data.projectId) as Promise<JsonReferenceRow[]>
  })

export const renderBibliography = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    await assertProjectOwned(data.projectId, context.user.id)
    const result = await renderProjectBibliography(data.projectId)
    // Re-type references' csl across the RPC boundary.
    return result as typeof result & { references: JsonReferenceRow[] }
  })

export const addReference = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(
    z.object({
      projectId: z.string().uuid(),
      resourceId: z.string().uuid().nullable().optional(),
      // CSL-JSON patch; validated loosely (citeproc owns the real shape).
      csl: z.record(z.string(), z.unknown()).nullable().optional(),
    })
  )
  .handler(async ({ data, context }): Promise<JsonReferenceRow> => {
    await assertProjectOwned(data.projectId, context.user.id)
    const row = await createReference({
      projectId: data.projectId,
      resourceId: data.resourceId ?? null,
      csl: (data.csl ?? null) as Partial<CslJson> | null,
    })
    return row as JsonReferenceRow
  })

export const updateReference = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(
    z.object({
      id: z.string().uuid(),
      csl: z.record(z.string(), z.unknown()),
    })
  )
  .handler(async ({ data, context }) => {
    // Verify ownership via join, then write back the full CSL-JSON.
    const [row] = await db
      .select({ id: references.id, key: references.citationKey })
      .from(references)
      .innerJoin(projects, eq(references.projectId, projects.id))
      .where(
        and(eq(references.id, data.id), eq(projects.userId, context.user.id))
      )
    if (!row) throw new Error("Reference not found")
    // Keep id/citationKey stable — they're the citeproc handle.
    const csl = { ...data.csl, id: row.key } as CslJson
    await db
      .update(references)
      .set({ cslJson: csl })
      .where(eq(references.id, data.id))
    return { success: true }
  })

export const deleteReference = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const [row] = await db
      .select({ id: references.id })
      .from(references)
      .innerJoin(projects, eq(references.projectId, projects.id))
      .where(
        and(eq(references.id, data.id), eq(projects.userId, context.user.id))
      )
    if (!row) throw new Error("Reference not found")
    await db.delete(references).where(eq(references.id, data.id))
    return { success: true }
  })

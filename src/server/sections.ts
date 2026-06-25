import { createServerFn } from "@tanstack/react-start"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { projects, sections } from "@/db/schema/app"
import { authedMiddleware } from "@/lib/auth-middleware"

/**
 * The document tree (PRD §5.3). Free-form projects have exactly one section;
 * structured / research projects have many, optionally nested. Content is
 * TipTap / ProseMirror JSON. Every op is scoped to a project owned by the
 * caller (AGENTS hard rule #2).
 */

/** TipTap/ProseMirror document JSON. Kept loose; the editor owns the shape. */
export type SectionContent = { type: "doc"; content?: unknown[] } & Record<
  string,
  unknown
>

/** A node in the outline — no content, so the tree stays cheap to load. */
export type OutlineNode = {
  id: string
  parentId: string | null
  order: number
  title: string | null
}

export type SectionDetail = OutlineNode & {
  projectId: string
  content: SectionContent | null
}

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue }

/**
 * Serializable projections used only to cross the server-fn RPC boundary —
 * `SectionContent` carries `unknown` (dynamic ProseMirror JSON) which the
 * Start RPC validator can't prove JSON-safe. It IS (stored as jsonb); the query
 * options re-assert the real types. Same trick as `messages.ts`.
 */
type JsonSection = Omit<SectionDetail, "content"> & { content: JsonValue }
type JsonOutlineNode = OutlineNode

/** Assert the project is owned by the user; returns it or throws. */
async function assertProjectOwned(projectId: string, userId: string) {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
  if (!project) throw new Error("Project not found")
  return project
}

/** Load a section by id, asserting the caller owns its project. */
async function loadOwnedSection(sectionId: string, userId: string) {
  const [row] = await db
    .select({
      id: sections.id,
      projectId: sections.projectId,
      parentId: sections.parentId,
      order: sections.order,
      title: sections.title,
      content: sections.content,
      userId: projects.userId,
    })
    .from(sections)
    .innerJoin(projects, eq(sections.projectId, projects.id))
    .where(eq(sections.id, sectionId))
  if (!row || row.userId !== userId) throw new Error("Section not found")
  return row
}

export const listSections = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }): Promise<OutlineNode[]> => {
    await assertProjectOwned(data.projectId, context.user.id)
    const rows = await db
      .select({
        id: sections.id,
        parentId: sections.parentId,
        order: sections.order,
        title: sections.title,
      })
      .from(sections)
      .where(eq(sections.projectId, data.projectId))
      .orderBy(asc(sections.order))
    return rows
  })

export const getSection = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }): Promise<JsonSection> => {
    const row = await loadOwnedSection(data.id, context.user.id)
    return {
      id: row.id,
      projectId: row.projectId,
      parentId: row.parentId,
      order: row.order,
      title: row.title,
      // jsonb is `unknown`; cast across the RPC boundary, re-assert in the query.
      content: row.content as JsonValue,
    }
  })

export const createSection = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(
    z.object({
      projectId: z.string().uuid(),
      parentId: z.string().uuid().nullable().optional(),
      title: z.string().max(200).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    await assertProjectOwned(data.projectId, context.user.id)
    const parentId = data.parentId ?? null

    // Append after the last sibling under the same parent.
    const siblings = await db
      .select({ order: sections.order })
      .from(sections)
      .where(
        and(
          eq(sections.projectId, data.projectId),
          parentId === null
            ? isNull(sections.parentId)
            : eq(sections.parentId, parentId)
        )
      )
    const nextOrder =
      siblings.reduce((max, s) => Math.max(max, s.order), -1) + 1

    const [section] = await db
      .insert(sections)
      .values({
        projectId: data.projectId,
        parentId,
        order: nextOrder,
        title: data.title ?? "Untitled section",
        content: null,
      })
      .returning({
        id: sections.id,
        parentId: sections.parentId,
        order: sections.order,
        title: sections.title,
      })
    return section satisfies JsonOutlineNode
  })

export const updateSection = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(
    z.object({
      id: z.string().uuid(),
      title: z.string().max(200).optional(),
      // ProseMirror JSON; validated loosely — the editor is the source of truth.
      content: z.record(z.string(), z.unknown()).nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    await loadOwnedSection(data.id, context.user.id)
    const patch: { title?: string; content?: SectionContent | null } = {}
    if (data.title !== undefined) patch.title = data.title
    if (data.content !== undefined)
      patch.content = data.content as SectionContent | null
    if (Object.keys(patch).length > 0) {
      await db.update(sections).set(patch).where(eq(sections.id, data.id))
    }
    return { success: true }
  })

export const moveSection = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(
    z.object({ id: z.string().uuid(), direction: z.enum(["up", "down"]) })
  )
  .handler(async ({ data, context }) => {
    const section = await loadOwnedSection(data.id, context.user.id)

    // Reorder within the section's sibling group only.
    const siblings = await db
      .select({ id: sections.id, order: sections.order })
      .from(sections)
      .where(
        and(
          eq(sections.projectId, section.projectId),
          section.parentId === null
            ? isNull(sections.parentId)
            : eq(sections.parentId, section.parentId)
        )
      )
      .orderBy(asc(sections.order))

    const index = siblings.findIndex((s) => s.id === data.id)
    const swapWith = data.direction === "up" ? index - 1 : index + 1
    if (swapWith < 0 || swapWith >= siblings.length) {
      return { success: false }
    }

    const a = siblings[index]
    const b = siblings[swapWith]
    await db.transaction(async (tx) => {
      await tx
        .update(sections)
        .set({ order: b.order })
        .where(eq(sections.id, a.id))
      await tx
        .update(sections)
        .set({ order: a.order })
        .where(eq(sections.id, b.id))
    })
    return { success: true }
  })

export const deleteSection = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const section = await loadOwnedSection(data.id, context.user.id)

    // parentId is a plain column (no FK cascade), so collect the subtree in app
    // code and delete it in one shot.
    const all = await db
      .select({ id: sections.id, parentId: sections.parentId })
      .from(sections)
      .where(eq(sections.projectId, section.projectId))

    const toDelete = new Set<string>([data.id])
    let grew = true
    while (grew) {
      grew = false
      for (const row of all) {
        if (
          row.parentId &&
          toDelete.has(row.parentId) &&
          !toDelete.has(row.id)
        ) {
          toDelete.add(row.id)
          grew = true
        }
      }
    }

    await db.delete(sections).where(inArray(sections.id, [...toDelete]))
    return { success: true }
  })

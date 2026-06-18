import { createServerFn } from "@tanstack/react-start"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { projects, sections } from "@/db/schema/app"
import { authedMiddleware } from "@/lib/auth-middleware"

const referenceFormat = z.enum([
  "apa",
  "mla",
  "chicago",
  "ieee",
  "harvard",
  "vancouver",
])

const createProjectSchema = z
  .object({
    title: z.string().min(1, "Title is required").max(200),
    type: z.enum(["freeform", "structured", "research"]),
    referenceFormat: referenceFormat.optional(),
  })
  .refine((v) => v.type !== "research" || v.referenceFormat, {
    message: "Research projects require a reference format",
    path: ["referenceFormat"],
  })

export const listProjects = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .handler(async ({ context }) => {
    return db
      .select()
      .from(projects)
      .where(eq(projects.userId, context.user.id))
      .orderBy(desc(projects.updatedAt))
  })

export const getProject = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // Re-check ownership against the session principal, not just the shape.
    const [project] = await db
      .select()
      .from(projects)
      .where(
        and(eq(projects.id, data.id), eq(projects.userId, context.user.id))
      )
    if (!project) throw new Error("Project not found")
    return project
  })

export const createProject = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(createProjectSchema)
  .handler(async ({ data, context }) => {
    // research projects are grounded strictly; everything else assists.
    const groundingMode = data.type === "research" ? "strict" : "assisted"

    const [project] = await db
      .insert(projects)
      .values({
        userId: context.user.id,
        title: data.title,
        type: data.type,
        groundingMode,
        referenceFormat: data.type === "research" ? data.referenceFormat : null,
      })
      .returning()

    // Every project starts with one section so the writing surface is never
    // empty. Free-form stays single-section; structured/research grow a tree.
    await db.insert(sections).values({
      projectId: project.id,
      order: 0,
      title: data.type === "freeform" ? project.title : "Introduction",
      content: null,
    })

    return project
  })

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // Scope the delete by user id so an attacker can't delete others' projects.
    await db
      .delete(projects)
      .where(
        and(eq(projects.id, data.id), eq(projects.userId, context.user.id))
      )
    return { success: true }
  })

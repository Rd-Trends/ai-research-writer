import { createServerFn } from "@tanstack/react-start"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import type { ResourceType } from "@/db/schema/app"
import { projects, resources } from "@/db/schema/app"
import { authedMiddleware } from "@/lib/auth-middleware"
import { enqueueIngest } from "@/server/queue"
import { buildStorageKey, deleteObject, putObject } from "@/server/storage"

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024 // 25 MB

const UPLOAD_TYPES: Record<string, ResourceType> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
}

/** Confirm the project exists and belongs to the session user. */
async function assertProjectOwnership(projectId: string, userId: string) {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
  if (!project) throw new Error("Project not found")
}

export const listResources = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    await assertProjectOwnership(data.projectId, context.user.id)
    return db
      .select()
      .from(resources)
      .where(eq(resources.projectId, data.projectId))
      .orderBy(desc(resources.createdAt))
  })

export const addUrlResource = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(
    z.object({
      projectId: z.string().uuid(),
      url: z.string().url("Enter a valid URL"),
    })
  )
  .handler(async ({ data, context }) => {
    await assertProjectOwnership(data.projectId, context.user.id)

    const [resource] = await db
      .insert(resources)
      .values({
        projectId: data.projectId,
        type: "url",
        title: data.url,
        sourceUrl: data.url,
        status: "pending",
      })
      .returning()

    await enqueueIngest({ resourceId: resource.id })
    return resource
  })

export const uploadResource = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator((data: unknown) => {
    if (!(data instanceof FormData))
      throw new Error("Expected multipart form data")
    const projectId = data.get("projectId")
    const file = data.get("file")
    if (typeof projectId !== "string") throw new Error("Missing projectId")
    if (!(file instanceof File)) throw new Error("Missing file")
    return { projectId, file }
  })
  .handler(async ({ data, context }) => {
    await assertProjectOwnership(data.projectId, context.user.id)

    const { file } = data
    const type = UPLOAD_TYPES[file.type]
    if (!type) {
      throw new Error("Unsupported file type. Upload a PDF or DOCX.")
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("File is too large (max 25 MB).")
    }

    const storageKey = buildStorageKey(data.projectId, file.name)
    await putObject(storageKey, new Uint8Array(await file.arrayBuffer()))

    const [resource] = await db
      .insert(resources)
      .values({
        projectId: data.projectId,
        type,
        title: file.name,
        storageKey,
        status: "pending",
      })
      .returning()

    await enqueueIngest({ resourceId: resource.id })
    return resource
  })

export const reingestResource = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const resource = await loadOwnedResource(data.id, context.user.id)
    await db
      .update(resources)
      .set({ status: "pending", error: null })
      .where(eq(resources.id, resource.id))
    await enqueueIngest({ resourceId: resource.id })
    return { success: true }
  })

export const deleteResource = createServerFn({ method: "POST" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const resource = await loadOwnedResource(data.id, context.user.id)
    // Chunks cascade via FK; remove the stored blob too.
    if (resource.storageKey) await deleteObject(resource.storageKey)
    await db.delete(resources).where(eq(resources.id, resource.id))
    return { success: true }
  })

/** Load a resource and verify its project belongs to the user. */
async function loadOwnedResource(resourceId: string, userId: string) {
  const [row] = await db
    .select({
      id: resources.id,
      storageKey: resources.storageKey,
    })
    .from(resources)
    .innerJoin(projects, eq(resources.projectId, projects.id))
    .where(and(eq(resources.id, resourceId), eq(projects.userId, userId)))
  if (!row) throw new Error("Resource not found")
  return row
}

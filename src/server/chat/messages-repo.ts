import { and, asc, eq } from "drizzle-orm"
import { db } from "@/db"
import { messages, projects } from "@/db/schema/app"
import type { ChatUIMessage } from "@/lib/chat-types"

/**
 * Server-only DB helpers for project chat. Kept out of `@/server/messages`
 * (which the client imports for the `listMessages` server fn) so that the
 * module-scope `db`/`postgres` import never leaks into the browser bundle —
 * `postgres` references the Node `Buffer` global and throws on load, which
 * breaks hydration app-wide.
 */

/** Confirm the project belongs to the user before touching its chat. */
export async function assertProjectOwnership(
  projectId: string,
  userId: string
) {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
  if (!project) throw new Error("Project not found")
  return project
}

/** Map a stored row to the UIMessage shape the chat UI renders. */
function toUIMessage(row: {
  id: string
  role: string
  parts: unknown
}): ChatUIMessage {
  return {
    id: row.id,
    role: row.role as ChatUIMessage["role"],
    parts: row.parts as ChatUIMessage["parts"],
  }
}

/** Load a project's chat history in order. Used server-side and by the UI loader. */
export async function loadProjectMessages(
  projectId: string
): Promise<ChatUIMessage[]> {
  const rows = await db
    .select({
      id: messages.id,
      role: messages.role,
      parts: messages.parts,
    })
    .from(messages)
    .where(eq(messages.projectId, projectId))
    .orderBy(asc(messages.createdAt))
  return rows.map(toUIMessage)
}

/**
 * Persist new messages for a turn. We store the rich parts (text + tool +
 * data-source) so the Sources panel re-renders on reload; the DB uuid becomes
 * the message id (AI SDK ids aren't uuids, and we never need to match them).
 */
export async function appendProjectMessages(
  projectId: string,
  newMessages: ChatUIMessage[]
): Promise<void> {
  if (newMessages.length === 0) return
  await db.insert(messages).values(
    newMessages.map((m) => ({
      projectId,
      role: m.role,
      parts: m.parts,
    }))
  )
}

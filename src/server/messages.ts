import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { authedMiddleware } from "@/lib/auth-middleware"
import {
  assertProjectOwnership,
  loadProjectMessages,
} from "@/server/chat/messages-repo"

export const listMessages = createServerFn({ method: "GET" })
  .middleware([authedMiddleware])
  .inputValidator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    await assertProjectOwnership(data.projectId, context.user.id)
    const rows = await loadProjectMessages(data.projectId)
    // UIMessage parts contain `unknown` tool input/output fields the RPC
    // serialization validator can't prove are JSON-safe. They ARE (stored as
    // jsonb); cast to a concrete JSON shape across the boundary and re-assert
    // the ChatUIMessage type in the query (`messagesQueryOptions`).
    return rows as unknown as JsonMessage[]
  })

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue }

/** Serializable projection used only to cross the server-fn RPC boundary. */
type JsonMessage = { id: string; role: string; parts: JsonValue }

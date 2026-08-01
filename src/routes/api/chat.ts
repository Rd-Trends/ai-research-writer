import { createFileRoute } from "@tanstack/react-router"
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type ModelMessage,
  smoothStream,
  stepCountIs,
  streamText,
} from "ai"
import { auth } from "@/lib/auth"
import {
  CHAT_MODES,
  type ChatMode,
  type ChatUIMessage,
  type EditorContext,
  isEditingMode,
} from "@/lib/chat-types"
import { chatModel } from "@/lib/models"
import { createEditorTools } from "@/server/chat/editor-tools"
import {
  appendProjectMessages,
  assertProjectOwnership,
  loadProjectMessages,
} from "@/server/chat/messages-repo"
import { buildSystemPrompt } from "@/server/chat/prompts"
import { createReferenceTools } from "@/server/chat/reference-tools"
import {
  createCitationRegistry,
  createSearchResourcesTool,
} from "@/server/chat/tools"

/**
 * Cap the agentic loop so a turn can't run away. Editing turns chain more tools
 * (readOutline → readSection → searchResources → editDocument → summary), so
 * give them more room than a plain Q&A turn.
 */
const MAX_STEPS = 8

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        // Server functions get auth via middleware; this is a raw route handler,
        // so check the session explicitly (AGENTS.md hard rule #2).
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session) return new Response("Unauthorized", { status: 401 })

        const body = (await request.json()) as {
          message?: ChatUIMessage
          projectId?: string
          mode?: ChatMode
          activeSectionId?: string | null
          editorContext?: EditorContext | null
        }
        const { message, projectId } = body
        const activeSectionId = body.activeSectionId ?? null
        const editorContext = body.editorContext ?? null
        const mode: ChatMode = CHAT_MODES.includes(body.mode as ChatMode)
          ? (body.mode as ChatMode)
          : "qa"

        if (!message || !projectId) {
          return new Response("Missing message or projectId", { status: 400 })
        }

        // Ownership + project shape (drives the grounding contract).
        const project = await assertProjectOwnership(projectId, session.user.id)

        const previous = await loadProjectMessages(projectId)
        const allMessages = [...previous, message]

        const system = buildSystemPrompt({
          mode,
          groundingMode: project.groundingMode,
          projectType: project.type,
          projectTitle: project.title,
        })

        const registry = createCitationRegistry()

        const stream = createUIMessageStream<ChatUIMessage>({
          originalMessages: allMessages,
          execute: async ({ writer }) => {
            const result = streamText({
              model: chatModel,
              system,
              // Word-chunk the assistant's prose so it streams smoothly into the
              // chat (the editor edit streams as tool-call input, which this
              // doesn't touch — that's smoothed client-side on re-render).
              experimental_transform: smoothStream({ chunking: "word" }),
              messages: await toModelMessages(allMessages),
              tools: {
                searchResources: createSearchResourcesTool({
                  projectId,
                  writer,
                  registry,
                }),
                // Read-only editor context (outline + live section/selection) is
                // available in EVERY mode, so the assistant can always reference
                // the document the user is writing. Only `editDocument` — the
                // write-back — is gated to document-acting modes, so Q&A /
                // Brainstorm can read the draft but never mutate it.
                ...(() => {
                  const { editDocument, ...readTools } = createEditorTools({
                    projectId,
                    activeSectionId,
                    editorContext,
                    writer,
                  })
                  return isEditingMode(mode)
                    ? { ...readTools, editDocument }
                    : readTools
                })(),
                // Reference management (CSL-JSON + citations) is a research-
                // project feature (PRD §5.4). listResources/listReferences/
                // addReference are available in all modes; insertCitation
                // mutates the document, so it's gated to editing modes like
                // editDocument.
                ...(() => {
                  if (project.type !== "research") return {}
                  const { insertCitation, ...refTools } = createReferenceTools({
                    projectId,
                    activeSectionId,
                    writer,
                  })
                  return isEditingMode(mode)
                    ? { ...refTools, insertCitation }
                    : refTools
                })(),
              },
              stopWhen: stepCountIs(MAX_STEPS),
            })
            writer.merge(result.toUIMessageStream())
          },
          onFinish: async ({ responseMessage }) => {
            // Persist the user turn and the assistant turn (with its rich
            // source/tool parts) so the chat + Sources panel survive a reload.
            await appendProjectMessages(projectId, [message, responseMessage])
          },
        })

        return createUIMessageStreamResponse({ stream })
      },
    },
  },
})

/**
 * Convert stored UI history to model messages, keeping only text parts from
 * prior turns. Past tool calls and their (large) retrieved passages are dropped
 * so each turn retrieves fresh and we don't re-pay for stale context or risk
 * dangling tool-call/result pairs.
 */
function toModelMessages(messages: ChatUIMessage[]): Promise<ModelMessage[]> {
  const textOnly = messages.map((m) => ({
    ...m,
    parts: m.parts.filter((p) => p.type === "text"),
  }))
  // Drop messages that ended up with no renderable content.
  const nonEmpty = textOnly.filter((m) => m.parts.length > 0)
  return convertToModelMessages(nonEmpty)
}

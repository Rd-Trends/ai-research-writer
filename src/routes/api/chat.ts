import { openai } from "@ai-sdk/openai"
import { createFileRoute } from "@tanstack/react-router"
import {
  convertToModelMessages,
  generateObject,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai"
import { z } from "zod"

const proofreadScopeSchema = z.enum(["selection", "document"])

const selectionSchema = z.object({
  from: z.number().int().nonnegative(),
  to: z.number().int().nonnegative(),
  html: z.string(),
  text: z.string(),
  isEmpty: z.boolean(),
})

const proofreadResultSchema = z.object({
  revisedHtml: z.string().min(1),
  summary: z.string().min(1).max(220),
  changes: z.array(
    z.object({
      oldText: z.string().min(1),
      newText: z.string(),
    })
  ),
})

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const body = (await request.json()) as {
          messages: UIMessage[]
          context?: string
          selection?: z.infer<typeof selectionSchema>
        }

        const { messages, context, selection } = body

        const systemPrompt = [
          "You are an expert AI research writing assistant.",
          "Help the user with research, writing, editing, and analysis tasks.",
          context
            ? `The user is currently working in the following context:\n${context}`
            : "",
          selection && !selection.isEmpty
            ? [
                "The user also has an active editor selection.",
                `Selected HTML:\n${selection.html}`,
                `Selected text:\n${selection.text}`,
              ].join("\n")
            : "",
          "If the user asks you to proofread, correct, revise, polish, or directly edit the document, use the `proofreadEditor` tool instead of only describing the edits.",
          "Use the `selection` scope when the user refers to the selected text, this section, or highlighted content and a selection is available. Otherwise use the `document` scope.",
          "After proofreading completes, briefly summarize the changes you made.",
          "Be concise, accurate, and helpful. If you're unsure about something, say so.",
        ]
          .filter(Boolean)
          .join("\n\n")

        const result = streamText({
          model: openai("gpt-4o-mini"),
          system: systemPrompt,
          messages: await convertToModelMessages(messages),
          tools: {
            proofreadEditor: {
              description:
                "Proofread the user's selected text or entire editor content and return revised HTML that preserves the existing structure.",
              inputSchema: z.object({
                scope: proofreadScopeSchema.describe(
                  "Whether to proofread the active selection or the whole document."
                ),
                instructions: z
                  .string()
                  .min(1)
                  .max(300)
                  .describe(
                    "The user's proofreading request, such as fixing grammar only or improving clarity."
                  ),
              }),
              execute: async ({ scope, instructions }) => {
                const hasSelection = Boolean(selection && !selection.isEmpty)
                const appliedScope =
                  scope === "selection" && hasSelection
                    ? "selection"
                    : "document"

                const targetHtml =
                  appliedScope === "selection"
                    ? (selection?.html ?? "")
                    : (context ?? "")

                if (!targetHtml.trim()) {
                  return {
                    applied: false,
                    appliedScope,
                    instructions,
                    range:
                      appliedScope === "selection" && selection
                        ? { from: selection.from, to: selection.to }
                        : undefined,
                    revisedHtml: "",
                    changes: [],
                    summary:
                      appliedScope === "selection"
                        ? "There is no active selection to proofread."
                        : "The editor is empty, so there is nothing to proofread.",
                  }
                }

                const proofreadResult = await generateObject({
                  model: openai("gpt-4o-mini"),
                  schema: proofreadResultSchema,
                  system: [
                    "You are proofreading HTML from a rich text editor.",
                    "Return the revised HTML and a 'changes' array listing every textual edit you make.",
                    "Each change must have 'oldText' (the exact original phrase as it appears in the source) and 'newText' (your replacement).",
                    "Only include entries where the text actually differs — do not list unchanged words.",
                    "For deletions, set 'newText' to an empty string.",
                    "Preserve the existing HTML structure and tags whenever possible.",
                    "Fix grammar, spelling, punctuation, and awkward phrasing per the user's instructions.",
                    "Do not wrap the result in <html> or <body> tags.",
                    "Do not add commentary, markdown fences, or explanations.",
                  ].join("\n"),
                  prompt: [
                    `Scope: ${appliedScope}`,
                    `User instructions: ${instructions}`,
                    "Original HTML fragment:",
                    targetHtml,
                  ].join("\n\n"),
                })

                return {
                  applied: true,
                  appliedScope,
                  instructions,
                  range:
                    appliedScope === "selection" && selection
                      ? { from: selection.from, to: selection.to }
                      : undefined,
                  revisedHtml: proofreadResult.object.revisedHtml,
                  changes: proofreadResult.object.changes ?? [],
                  summary: proofreadResult.object.summary,
                }
              },
            },
          },
          stopWhen: stepCountIs(3),
        })

        return result.toUIMessageStreamResponse()
      },
    },
  },
})

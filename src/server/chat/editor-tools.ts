import { tool, type UIMessageStreamWriter } from "ai"
import { asc, eq } from "drizzle-orm"
import { nanoid } from "nanoid"
import { z } from "zod"
import { db } from "@/db"
import { sections } from "@/db/schema/app"
import type {
  ChatUIMessage,
  EditDocumentOutput,
  EditorContext,
} from "@/lib/chat-types"
import { sectionToText } from "@/server/chat/section-text"
import type { SectionContent } from "@/server/sections"

/**
 * Editor tools (PRD §7) connecting the assistant to the writing surface. The
 * read tools (`readOutline` / `readSection`) give the agent context from the
 * live editor and the project's section tree; `editDocument` writes back.
 *
 * Edits are *applied client-side* to the live TipTap editor. The model authors
 * the full `html` as `editDocument`'s input (keeping grounding/citations on the
 * main agent), and `execute` re-streams it as transient `data-editStream` parts
 * which the chat panel applies once, in order, as a tracked suggestion — the
 * same client-applied pattern as `insertCitation`/`data-applyCitation`. The
 * server never touches ProseMirror; the live editor is the source of truth.
 *
 * `readSection` for the active section prefers `editorContext` — the live
 * editor snapshot sent with the turn — so the agent sees unsaved edits and the
 * user's current selection, not just the last text persisted to the DB.
 */
export function createEditorTools(opts: {
  projectId: string
  activeSectionId: string | null
  editorContext: EditorContext | null
  writer: UIMessageStreamWriter<ChatUIMessage>
}) {
  return {
    readOutline: tool({
      description:
        "Read the project's section outline (titles only) to understand the " +
        "document structure before drafting or editing.",
      inputSchema: z.object({}),
      execute: async () => {
        const rows = await db
          .select({
            id: sections.id,
            parentId: sections.parentId,
            order: sections.order,
            title: sections.title,
          })
          .from(sections)
          .where(eq(sections.projectId, opts.projectId))
          .orderBy(asc(sections.order))
        if (rows.length === 0) return { outline: "(no sections yet)" }
        return {
          outline: renderOutline(rows),
          activeSectionId: opts.activeSectionId,
        }
      },
    }),

    readSection: tool({
      description:
        "Read the current plain-text content of a document section, plus the " +
        "user's current selection if any. Omit sectionId to read the section " +
        "the user is currently editing. Call this before editing so your " +
        "changes fit the existing text and respect what the user highlighted.",
      inputSchema: z.object({
        sectionId: z
          .string()
          .uuid()
          .optional()
          .describe("Defaults to the active section."),
      }),
      execute: async ({ sectionId }) => {
        const id = sectionId ?? opts.activeSectionId
        if (!id) return { text: "", note: "No active section to read." }

        // For the active section, prefer the live editor snapshot — it reflects
        // unsaved edits and the current selection. Fall back to the DB for it
        // only if the client sent no snapshot.
        const ctx = opts.editorContext
        const selection = ctx?.selectionText?.trim()
        if (id === opts.activeSectionId && ctx && ctx.sectionId === id) {
          return {
            title: ctx.title,
            text: ctx.text,
            ...(selection
              ? {
                  selection,
                  note: "The text above is the user's current selection.",
                }
              : {}),
            source: "live-editor",
          }
        }

        const [row] = await db
          .select({
            projectId: sections.projectId,
            title: sections.title,
            content: sections.content,
          })
          .from(sections)
          .where(eq(sections.id, id))
        // Hard project scoping — never read across tenants (AGENTS rule #2).
        if (!row || row.projectId !== opts.projectId) {
          return { text: "", note: "Section not found in this project." }
        }
        return {
          title: row.title,
          text: sectionToText(row.content as SectionContent | null),
        }
      },
    }),

    editDocument: tool({
      description:
        "Apply an edit to the active document section. The edit is applied to " +
        "the live editor. `html` must be a small, valid HTML fragment using " +
        "only <p>, <h1>-<h3>, <ul>/<ol>/<li>, <blockquote>, <strong>, <em>, " +
        "<a>, <br>. Ops: 'replaceSelection' (replace the user's selection or " +
        "insert at the cursor), 'insertAtEnd' (append), 'replaceDocument' " +
        "(replace the whole section). Prefer the smallest scope that does the job.",
      inputSchema: z.object({
        op: z.enum(["replaceSelection", "insertAtEnd", "replaceDocument"]),
        html: z
          .string()
          .min(1)
          .describe("A constrained HTML fragment to apply."),
      }),
      // The live editor is the source of truth and lives on the client. We
      // re-stream the authored `html` as transient `data-editStream` parts so it
      // fills into the editor as a tracked suggestion (applied client-side in
      // onData), then echo the op so the agent loop continues.
      execute: async ({ op, html }): Promise<EditDocumentOutput> => {
        if (!opts.activeSectionId) {
          return {
            op,
            applied: false,
            note: "No section is open, so the edit could not be applied.",
          }
        }
        await streamEditToClient(opts.writer, op, html)
        return { op, applied: true }
      },
    }),
  }
}

/**
 * Re-stream an authored HTML fragment to the client as transient
 * `data-editStream` parts (start → deltas → end), chunked word-by-word with a
 * small delay so it reveals smoothly in the editor (mirrors the AI SDK
 * `smoothStream` cadence). The client accumulates the deltas and re-renders the
 * tracked suggestion; see `pushStreamingEditHtml`.
 */
async function streamEditToClient(
  writer: UIMessageStreamWriter<ChatUIMessage>,
  op: EditDocumentOutput["op"],
  html: string
): Promise<void> {
  const changeId = nanoid()
  writer.write({
    type: "data-editStream",
    transient: true,
    data: { changeId, op, phase: "start", html: "" },
  })
  // Word-sized chunks (each word plus its trailing whitespace). Splitting mid-tag
  // is harmless: the client re-parses the full accumulated HTML each delta and
  // the parser closes any truncated trailing tag leniently.
  const chunks = html.match(/\S+\s*/g) ?? [html]
  for (const chunk of chunks) {
    writer.write({
      type: "data-editStream",
      transient: true,
      data: { changeId, op, phase: "delta", html: chunk },
    })
    await delay(12)
  }
  writer.write({
    type: "data-editStream",
    transient: true,
    data: { changeId, op, phase: "end", html: "" },
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function renderOutline(
  rows: {
    id: string
    parentId: string | null
    order: number
    title: string | null
  }[]
): string {
  const byParent = new Map<string | null, typeof rows>()
  for (const r of rows) {
    const list = byParent.get(r.parentId) ?? []
    list.push(r)
    byParent.set(r.parentId, list)
  }
  const lines: string[] = []
  const walk = (parentId: string | null, depth: number) => {
    const children = (byParent.get(parentId) ?? []).sort(
      (a, b) => a.order - b.order
    )
    for (const c of children) {
      lines.push(`${"  ".repeat(depth)}- ${c.title ?? "Untitled"} (${c.id})`)
      walk(c.id, depth + 1)
    }
  }
  walk(null, 0)
  return lines.join("\n")
}

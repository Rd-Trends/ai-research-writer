import type { UIMessage } from "ai"
import type { ChunkLocator, ResourceType } from "@/db/schema/app"

/**
 * Shared chat types used by both the server (generation) and the client
 * (`useChat`). Keep this file free of server-only imports so it can ship to the
 * browser bundle.
 */

/**
 * Chat modes are system-prompt presets (PRD §5.2). Q&A and Brainstorm are
 * pure-conversation modes; Proofread / Edit / Draft act on the active document
 * section via the `editDocument` tool (M3 — the writing surface).
 */
export const CHAT_MODES = [
  "qa",
  "brainstorm",
  "draft",
  "edit",
  "proofread",
] as const
export type ChatMode = (typeof CHAT_MODES)[number]

export const MODE_LABELS: Record<ChatMode, string> = {
  qa: "Q&A",
  brainstorm: "Brainstorm",
  draft: "Draft",
  edit: "Edit",
  proofread: "Proofread",
}

/** Modes that act on the document get the editor toolset (readSection/editDocument). */
export const EDITING_MODES = ["draft", "edit", "proofread"] as const
export function isEditingMode(mode: ChatMode): boolean {
  return (EDITING_MODES as readonly string[]).includes(mode)
}

/**
 * `editDocument` tool contract (PRD §5.3 — AI actions mutate the editor via
 * tool calls, not raw text dumps). `html` is a constrained HTML fragment the
 * live TipTap editor parses; the client applies the op to the active section.
 */
export type EditDocumentOp =
  | "replaceSelection"
  | "insertAtEnd"
  | "replaceDocument"

export type EditDocumentInput = {
  op: EditDocumentOp
  html: string
}

export type EditDocumentOutput = {
  op: EditDocumentOp
  applied: boolean
  note?: string
}

/**
 * `insertCitation` tool contract (PRD §5.4). The model passes a `referenceId`;
 * the server tool resolves it to the reference's `citationKey` + provisional
 * `label` and echoes them, and the client inserts a citation node bound to that
 * reference into the live editor (same client-applied pattern as `editDocument`).
 */
export type InsertCitationOutput = {
  referenceId: string
  citationKey: string
  label: string
  applied: boolean
  note?: string
}

/**
 * A snapshot of the live editor sent with each chat turn so the assistant reads
 * the document the user is actually looking at — including unsaved edits (within
 * the autosave debounce) and the current selection — rather than the last text
 * persisted to the DB. Captured client-side from the shared `editorRef`.
 */
export type EditorContext = {
  sectionId: string | null
  title: string | null
  /** Plain text of the whole active section as it currently stands in the editor. */
  text: string
  /** The user's current selection, or "" when the selection is empty. */
  selectionText: string
}

/**
 * A source emitted alongside the answer. `citation` is the stable [n] marker
 * the model uses inline; the rest lets the Sources UI point back to the exact
 * passage (PRD §6 — every factual claim is traceable to a chunk).
 */
export type SourceData = {
  citation: number
  chunkId: string
  resourceId: string
  resourceTitle: string
  resourceType: ResourceType
  sourceUrl: string | null
  locator: ChunkLocator | null
  snippet: string
}

/**
 * Transient `data-applyCitation` part the server streams to insert a citation
 * node into the live editor (AI SDK "Streaming Custom Data"). Transient because
 * the editor content is the persisted artifact, so the instruction must not live
 * in message history and re-apply on reload.
 */
export type ApplyCitationData = {
  referenceId: string
  citationKey: string
  label: string
  sectionId: string
}

/**
 * Transient `data-editStream` part the server streams to apply an `editDocument`
 * op to the live editor (same client-applied pattern as `data-applyCitation`,
 * modelled on the Vercel AI artifact streaming flow). The model authors the full
 * `html` as the tool input — keeping grounding/citations on the main agent — and
 * `execute` re-streams it here in small chunks so it fills into the editor as a
 * tracked suggestion. The client applies each part once, in order:
 *  - `start` opens the edit (marks any replaced content for deletion),
 *  - `delta` appends `html` and re-renders the growing suggestion,
 *  - `end` finalises it.
 * Transient because the suggestion serializes into the saved document, so it must
 * not live in message history and re-apply on reload.
 */
export type EditStreamData = {
  changeId: string
  op: EditDocumentOp
  phase: "start" | "delta" | "end"
  /** Incremental HTML chunk to append (only meaningful on `delta`). */
  html: string
}

export type ChatDataParts = {
  source: SourceData
  applyCitation: ApplyCitationData
  editStream: EditStreamData
}

export type ChatMetadata = {
  mode?: ChatMode
}

/** The UIMessage shape persisted in the DB and rendered by the chat UI. */
export type ChatUIMessage = UIMessage<ChatMetadata, ChatDataParts>

/** Render a locator as a short human label, e.g. "p. 4" or "Methods". */
export function formatLocator(locator: ChunkLocator | null): string | null {
  if (!locator) return null
  if (locator.page != null) return `p. ${locator.page}`
  if (locator.heading) return locator.heading
  return null
}

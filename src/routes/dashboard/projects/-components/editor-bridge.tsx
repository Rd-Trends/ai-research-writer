import type { Editor } from "@tiptap/react"
import { nanoid } from "nanoid"
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
  useState,
} from "react"
import type { EditDocumentOp, EditorContext } from "@/lib/chat-types"
import type { CitationAttrs } from "./citation-node"

/**
 * Shares the live TipTap editor instance and the active section between the
 * writing surface and the chat panel, so the assistant's `editDocument` tool
 * calls can be applied to the document the user is actually looking at
 * (PRD §5.3 — edits mutate the editor, they aren't dumped as text).
 */
type EditorBridge = {
  editorRef: RefObject<Editor | null>
  activeSectionId: string | null
  setActiveSectionId: (id: string | null) => void
}

const EditorBridgeContext = createContext<EditorBridge | null>(null)

export function EditorBridgeProvider({ children }: { children: ReactNode }) {
  const editorRef = useRef<Editor | null>(null)
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  return (
    <EditorBridgeContext.Provider
      value={{ editorRef, activeSectionId, setActiveSectionId }}
    >
      {children}
    </EditorBridgeContext.Provider>
  )
}

export function useEditorBridge(): EditorBridge {
  const value = useContext(EditorBridgeContext)
  if (!value) {
    throw new Error("useEditorBridge must be used within EditorBridgeProvider")
  }
  return value
}

/**
 * Snapshot the live editor so the assistant reads what the user is actually
 * looking at — including unsaved edits and the current selection — instead of
 * the last text persisted to the DB. Returns null when no editor/section is
 * mounted. Sent with each chat turn (see ChatPanel) and consumed by the server
 * `readSection` tool.
 */
export function captureEditorContext(
  editor: Editor | null,
  sectionId: string | null,
  title: string | null
): EditorContext | null {
  if (!editor || !sectionId) return null
  const { from, to, empty } = editor.state.selection
  return {
    sectionId,
    title,
    text: editor.getText(),
    selectionText: empty ? "" : editor.state.doc.textBetween(from, to, "\n"),
  }
}

/**
 * In-flight state for one streamed `editDocument` op. The assistant's `html`
 * arrives progressively (AI SDK streams the tool-call input), so we render the
 * *whole accumulated fragment* on each delta and let ProseMirror diff it — the
 * pattern the Vercel AI chatbot uses for streaming a document into its editor
 * (rebuild from the full content, replace the region in one transaction). PM's
 * view then patches only the changed tail, so completed text doesn't flicker and
 * formatting (headings, bold, lists) renders live instead of as plain text.
 *  - `insertStart` is the fixed doc position where the streamed insertion begins
 *    (just past any struck-out replaced content); it never moves.
 *  - `insertedLen` is the current size of the rendered region
 *    `[insertStart, insertStart + insertedLen]`, replaced wholesale each delta.
 * All inserted text shares one `changeId` so it reviews/accepts as one change.
 * Positions are tracked as integers because every mutation between deltas is
 * ours (we don't expect the user to type into a section the AI is writing).
 */
export type StreamingEdit = {
  op: EditDocumentOp
  changeId: string
  insertStart: number
  insertedLen: number
}

/**
 * Open a streamed assistant edit: mark any replaced content for deletion (kept
 * visible/struck for review) and return the cursor for where the rewrite will be
 * appended. Returns null when there is no editor mounted. Feed deltas to
 * `pushStreamingEditHtml` and close with `finishStreamingEdit`.
 */
export function beginStreamingEdit(
  editor: Editor | null,
  op: EditDocumentOp
): StreamingEdit | null {
  if (!editor) return null
  const changeId = nanoid()
  let insertStart: number

  switch (op) {
    case "insertAtEnd":
      insertStart = editor.state.doc.content.size
      break
    case "replaceDocument": {
      // Mark the whole existing document for deletion, then append the rewrite.
      const docEnd = editor.state.doc.content.size
      editor
        .chain()
        .focus()
        .markAiDeletion({ from: 0, to: docEnd }, changeId, op)
        .run()
      insertStart = editor.state.doc.content.size
      break
    }
    case "replaceSelection": {
      const { from, to, empty } = editor.state.selection
      if (empty) {
        insertStart = from
      } else {
        // Mark the selection for deletion, insert the replacement right after it.
        editor.chain().focus().markAiDeletion({ from, to }, changeId, op).run()
        insertStart = to
      }
      break
    }
    default:
      return null
  }

  return { op, changeId, insertStart, insertedLen: 0 }
}

/**
 * Render the current accumulated `html` for a streamed edit. The full fragment
 * is re-parsed and the previously-rendered region replaced in one transaction,
 * then re-marked as a single tracked insertion. Re-parsing each delta is what
 * makes formatting appear live — the editor's HTML parser closes a truncated
 * trailing tag (`<p>hal` → `<p>hal</p>`) leniently, so partial HTML is safe — and
 * the single replace lets ProseMirror diff old↔new and patch only the growing
 * tail (no flicker on settled text). Mutates `edit` in place.
 */
export function pushStreamingEditHtml(
  editor: Editor | null,
  edit: StreamingEdit,
  html: string
): void {
  if (!editor) return
  const { insertStart, insertedLen } = edit
  const before = editor.state.doc.content.size

  // Replace the whole rendered region (or insert at the cursor on the first
  // delta) with the full accumulated HTML. insertContentAt parses the fragment
  // through the editor schema, so blocks/marks render structurally.
  const target =
    insertedLen > 0
      ? { from: insertStart, to: insertStart + insertedLen }
      : insertStart
  editor.chain().insertContentAt(target, html).run()

  // New region size: we removed the old region (insertedLen) and added content,
  // so the rendered length is the net doc-size change plus what we replaced.
  const newLen = editor.state.doc.content.size - before + insertedLen
  if (newLen > 0) {
    editor
      .chain()
      .markAiInsertion(
        { from: insertStart, to: insertStart + newLen },
        edit.changeId,
        edit.op
      )
      .run()
  }
  edit.insertedLen = Math.max(0, newLen)
}

/** Close a streamed edit: drop the cursor just past the inserted suggestion so
 * the user isn't left inside it. Call after the final `pushStreamingEditHtml`. */
export function finishStreamingEdit(
  editor: Editor | null,
  edit: StreamingEdit
): void {
  if (!editor) return
  editor
    .chain()
    .focus()
    .setTextSelection(edit.insertStart + edit.insertedLen)
    .run()
}

/**
 * Insert an in-text citation node (bound to a reference) into the live editor at
 * the cursor. Used by both the assistant's `insertCitation` tool (applied
 * client-side, like `editDocument`) and the manual "Insert" action in the
 * References panel. Returns whether it was applied.
 */
export function insertCitationIntoEditor(
  editor: Editor | null,
  attrs: CitationAttrs
): boolean {
  if (!editor || !attrs.referenceId) return false
  return editor.chain().focus().insertCitation(attrs).run()
}

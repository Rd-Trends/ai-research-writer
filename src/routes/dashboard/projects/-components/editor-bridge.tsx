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
 * Apply an assistant edit op to the live editor as a *tracked suggestion* rather
 * than an in-place mutation (see ai-suggestions.ts). New text is wrapped in an
 * insertion mark and replaced text is wrapped in a deletion mark (kept until the
 * author accepts/rejects), all sharing one `changeId`. `html` is a constrained
 * HTML fragment (see the editDocument tool) parsed against the editor schema.
 * Returns whether it was applied (false when there is no editor mounted).
 */
export function applyEditToEditor(
  editor: Editor | null,
  op: EditDocumentOp,
  html: string
): boolean {
  if (!editor) return false
  const changeId = nanoid()

  switch (op) {
    case "insertAtEnd": {
      const at = editor.state.doc.content.size
      return insertAsSuggestion(editor, html, at, changeId, op)
    }

    case "replaceDocument": {
      const docEnd = editor.state.doc.content.size
      // Mark the whole existing document for deletion, then append the rewrite
      // as an insertion. The old text stays visible (struck-through) for review.
      editor
        .chain()
        .focus()
        .markAiDeletion({ from: 0, to: docEnd }, changeId, op)
        .run()
      const at = editor.state.doc.content.size
      return insertAsSuggestion(editor, html, at, changeId, op)
    }

    case "replaceSelection": {
      const { from, to, empty } = editor.state.selection
      if (empty) {
        // Nothing selected — a pure insertion at the cursor.
        return insertAsSuggestion(editor, html, from, changeId, op)
      }
      // Mark the selection for deletion, then insert the replacement right after
      // it so the diff reads old → new.
      editor.chain().focus().markAiDeletion({ from, to }, changeId, op).run()
      return insertAsSuggestion(editor, html, to, changeId, op)
    }

    default:
      return false
  }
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

/**
 * Insert `html` at `pos` and wrap exactly the inserted span in an insertion
 * mark. We measure the doc size before/after so the marked range is precise
 * regardless of how many block nodes the fragment expands into.
 */
function insertAsSuggestion(
  editor: Editor,
  html: string,
  pos: number,
  changeId: string,
  op: EditDocumentOp
): boolean {
  const sizeBefore = editor.state.doc.content.size
  editor.chain().focus().insertContentAt(pos, html).run()
  const delta = editor.state.doc.content.size - sizeBefore
  if (delta <= 0) return false
  editor
    .chain()
    .markAiInsertion({ from: pos, to: pos + delta }, changeId, op)
    // Drop the cursor after the suggestion so the user isn't left inside it.
    .setTextSelection(pos + delta)
    .run()
  return true
}

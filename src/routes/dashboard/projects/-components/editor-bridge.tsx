import type { Editor } from "@tiptap/react"
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
  useState,
} from "react"
import type { EditDocumentOp } from "@/lib/chat-types"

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
 * Apply an assistant edit op to the live editor. `html` is a constrained HTML
 * fragment (see the editDocument tool); TipTap parses it against its schema.
 * Returns whether it was applied (false when there is no editor mounted).
 */
export function applyEditToEditor(
  editor: Editor | null,
  op: EditDocumentOp,
  html: string
): boolean {
  if (!editor) return false
  switch (op) {
    case "replaceDocument":
      editor.chain().focus().setContent(html).run()
      return true
    case "insertAtEnd":
      editor.chain().focus("end").insertContent(html).run()
      return true
    case "replaceSelection":
      // Replaces the current selection, or inserts at the cursor if collapsed.
      editor.chain().focus().insertContent(html).run()
      return true
    default:
      return false
  }
}

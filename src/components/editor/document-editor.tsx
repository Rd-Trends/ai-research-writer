import Placeholder from "@tiptap/extension-placeholder"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
} from "lucide-react"
import { Button } from "@/components/ui/button"

interface DocumentEditorProps {
  documentId: string
  title: string
  content: string
  onUpdate: (html: string) => void
  placeholder?: string
}

export function DocumentEditor({
  documentId,
  title,
  content,
  onUpdate,
  placeholder = "Start writing…",
}: DocumentEditorProps) {
  const editor = useEditor(
    {
      extensions: [
        StarterKit,
        Placeholder.configure({ placeholder }),
      ],
      content,
      immediatelyRender: false,
      onUpdate: ({ editor: currentEditor }) => {
        onUpdate(currentEditor.getHTML())
      },
      editorProps: {
        attributes: {
          class:
            "prose-editor min-h-[calc(100vh-12rem)] px-6 py-4 focus:outline-none",
        },
      },
    },
    [documentId]
  )

  if (!editor) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Loading editor…
      </div>
    )
  }

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="text-[0.65rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
            Editor
          </p>
          <p className="truncate text-sm font-medium">{title}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <ToolbarButton
            label="Bold"
            isActive={editor.isActive("bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label="Italic"
            isActive={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label="Heading 2"
            isActive={editor.isActive("heading", { level: 2 })}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            <Heading2 className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label="Heading 3"
            isActive={editor.isActive("heading", { level: 3 })}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            <Heading3 className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label="Bullet list"
            isActive={editor.isActive("bulletList")}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label="Ordered list"
            isActive={editor.isActive("orderedList")}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered className="size-3.5" />
          </ToolbarButton>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <EditorContent editor={editor} />
      </div>
    </section>
  )
}

function ToolbarButton({
  label,
  isActive,
  onClick,
  children,
}: {
  label: string
  isActive: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant={isActive ? "secondary" : "ghost"}
      size="icon-sm"
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

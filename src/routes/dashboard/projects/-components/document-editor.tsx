import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query"
import Placeholder from "@tiptap/extension-placeholder"
import { type Content, type Editor, EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  Bold,
  Check,
  FileText,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Redo2,
  Undo2,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { sectionKeys, sectionQueryOptions } from "@/lib/queries"
import { cn } from "@/lib/utils"
import type { SectionContent, SectionDetail } from "@/server/sections"
import { updateSection } from "@/server/sections"
import { useEditorBridge } from "./editor-bridge"

const AUTOSAVE_MS = 800

type SaveStatus = "idle" | "saving" | "saved"

export function DocumentEditor({ projectId }: { projectId: string }) {
  const { activeSectionId } = useEditorBridge()

  if (!activeSectionId) {
    return (
      <EditorFrame>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
          <FileText className="size-6" />
          <p className="text-sm">Select or create a section to start writing.</p>
        </div>
      </EditorFrame>
    )
  }

  // Remount per section so the editor always starts from that section's content.
  return (
    <SectionEditorLoader
      key={activeSectionId}
      sectionId={activeSectionId}
      projectId={projectId}
    />
  )
}

function SectionEditorLoader({
  sectionId,
  projectId,
}: {
  sectionId: string
  projectId: string
}) {
  const { data, isPending } = useQuery(sectionQueryOptions(sectionId))
  if (isPending || !data) {
    return (
      <EditorFrame>
        <div className="space-y-3 p-5">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      </EditorFrame>
    )
  }
  return <SectionEditor section={data} projectId={projectId} />
}

function SectionEditor({
  section,
  projectId,
}: {
  section: SectionDetail
  projectId: string
}) {
  const { editorRef } = useEditorBridge()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<SaveStatus>("idle")
  const [title, setTitle] = useState(section.title ?? "")
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const save = useMutation({
    mutationFn: (vars: { content?: SectionContent; title?: string }) =>
      updateSection({ data: { id: section.id, ...vars } }),
  })

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder: "Write here, or ask the assistant to draft a section…",
      }),
    ],
    // ProseMirror JSON (or empty string for a new section).
    content: (section.content ?? "") as Content,
    editorProps: {
      attributes: { class: "tiptap focus:outline-none" },
    },
    onUpdate: ({ editor: ed }) => {
      setStatus("saving")
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        const content = ed.getJSON() as SectionContent
        save.mutate(
          { content },
          {
            onSuccess: () => {
              setStatus("saved")
              // Keep the cached section in sync so a remount has fresh content.
              queryClient.setQueryData(
                sectionKeys.detail(section.id),
                (prev: SectionDetail | undefined) =>
                  prev ? { ...prev, content } : prev
              )
            },
          }
        )
      }, AUTOSAVE_MS)
    },
  })

  // Expose the live editor to the chat panel so assistant edits land here.
  useEffect(() => {
    editorRef.current = editor
    return () => {
      if (editorRef.current === editor) editorRef.current = null
    }
  }, [editor, editorRef])

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  const commitTitle = () => {
    const next = title.trim() || "Untitled section"
    if (next === section.title) return
    save.mutate(
      { title: next },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({
            queryKey: sectionKeys.list(projectId),
          })
        },
      }
    )
  }

  return (
    <EditorFrame>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          placeholder="Section title"
          className="flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-muted-foreground"
        />
        <SaveIndicator status={status} />
      </div>

      <Toolbar editor={editor} />

      <div className="doc-editor flex-1 overflow-y-auto px-5 py-4">
        <EditorContent editor={editor} className="h-full" />
      </div>
    </EditorFrame>
  )
}

function EditorFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-[calc(100vh-12rem)] min-h-[480px] flex-col rounded-2xl border bg-card">
      {children}
    </div>
  )
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "saving") {
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" /> Saving
      </span>
    )
  }
  if (status === "saved") {
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Check className="size-3" /> Saved
      </span>
    )
  }
  return null
}

function Toolbar({ editor }: { editor: Editor | null }) {
  if (!editor) return <div className="h-9 border-b" />
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b px-2 py-1">
      <ToolbarButton
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
        label="Bold"
      >
        <Bold className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        label="Italic"
      >
        <Italic className="size-4" />
      </ToolbarButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolbarButton
        active={editor.isActive("heading", { level: 1 })}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 1 }).run()
        }
        label="Heading 1"
      >
        <Heading1 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("heading", { level: 2 })}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 2 }).run()
        }
        label="Heading 2"
      >
        <Heading2 className="size-4" />
      </ToolbarButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolbarButton
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        label="Bullet list"
      >
        <List className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        label="Numbered list"
      >
        <ListOrdered className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        label="Quote"
      >
        <Quote className="size-4" />
      </ToolbarButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolbarButton
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!editor.can().undo()}
        label="Undo"
      >
        <Undo2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!editor.can().redo()}
        label="Redo"
      >
        <Redo2 className="size-4" />
      </ToolbarButton>
    </div>
  )
}

function ToolbarButton({
  active,
  disabled,
  onClick,
  label,
  children,
}: {
  active?: boolean
  disabled?: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("size-7", active && "bg-accent text-accent-foreground")}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {children}
    </Button>
  )
}

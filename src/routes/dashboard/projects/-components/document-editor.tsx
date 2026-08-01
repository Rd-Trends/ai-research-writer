import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Highlight from "@tiptap/extension-highlight"
import Placeholder from "@tiptap/extension-placeholder"
import Subscript from "@tiptap/extension-subscript"
import Superscript from "@tiptap/extension-superscript"
import TextAlign from "@tiptap/extension-text-align"
import Typography from "@tiptap/extension-typography"
import {
  type Content,
  type Editor,
  EditorContent,
  useEditor,
} from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Code,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Sparkles,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { sectionKeys, sectionQueryOptions } from "@/lib/queries"
import { cn } from "@/lib/utils"
import type { SectionContent, SectionDetail } from "@/server/sections"
import { updateSection } from "@/server/sections"
import {
  AiSuggestions,
  collectPendingChanges,
  type PendingChange,
} from "./ai-suggestions"
import { Citation } from "./citation-node"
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
          <p className="text-sm">
            Select or create a section to start writing.
          </p>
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
  const [changes, setChanges] = useState<PendingChange[]>([])
  const [wordCount, setWordCount] = useState(0)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const save = useMutation({
    mutationFn: (vars: { content?: SectionContent; title?: string }) =>
      updateSection({ data: { id: section.id, ...vars } }),
  })

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      // StarterKit (v3) already bundles bold/italic/strike/code/underline/link/
      // heading/lists/blockquote/horizontalRule — only add what it doesn't.
      StarterKit.configure({
        link: { openOnClick: false, autolink: true },
      }),
      Placeholder.configure({
        placeholder: "Write here, or ask the assistant to draft a section…",
      }),
      Highlight,
      Subscript,
      Superscript,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Typography,
      AiSuggestions,
      Citation,
    ],
    // ProseMirror JSON (or empty string for a new section).
    content: (section.content ?? "") as Content,
    editorProps: {
      attributes: { class: "tiptap focus:outline-none" },
    },
    onUpdate: ({ editor: ed }) => {
      setChanges(collectPendingChanges(ed))
      setWordCount(countWords(ed.getText()))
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

  // Expose the live editor to the chat panel so assistant edits land here, and
  // seed the suggestion review + word count from the (possibly pre-suggested)
  // initial content.
  useEffect(() => {
    editorRef.current = editor
    if (editor) {
      setChanges(collectPendingChanges(editor))
      setWordCount(countWords(editor.getText()))
    }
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
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3">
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

      {changes.length > 0 && (
        <SuggestionReview editor={editor} changes={changes} />
      )}

      <div className="doc-editor flex-1 overflow-y-auto px-5 py-4">
        <EditorContent editor={editor} className="h-full" />
      </div>

      <div className="flex items-center justify-between border-t px-3 py-1.5 text-xs text-muted-foreground">
        <span>
          {wordCount} word{wordCount === 1 ? "" : "s"}
        </span>
        {changes.length > 0 && (
          <span className="flex items-center gap-1 text-primary">
            <Sparkles className="size-3" />
            {changes.length} suggestion{changes.length === 1 ? "" : "s"} to
            review
          </span>
        )}
      </div>
    </EditorFrame>
  )
}

function EditorFrame({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-0 flex-col bg-card">{children}</div>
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

/**
 * The assistant's pending edits, shown as a reviewable diff. The author can
 * accept/reject each change or all of them at once. Inline, insertions render
 * green and deletions render struck-through (see styles.css).
 */
function SuggestionReview({
  editor,
  changes,
}: {
  editor: Editor | null
  changes: PendingChange[]
}) {
  if (!editor) return null

  const jumpTo = (change: PendingChange) => {
    editor.chain().focus().setTextSelection(change.from).scrollIntoView().run()
  }

  const opLabel: Record<NonNullable<PendingChange["op"]>, string> = {
    replaceSelection: "Replaced selection",
    insertAtEnd: "Added to section",
    replaceDocument: "Rewrote section",
  }

  return (
    <div className="border-b bg-primary/5">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
          <Sparkles className="size-3.5" />
          {changes.length} assistant suggestion
          {changes.length === 1 ? "" : "s"}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-2 text-xs"
            onClick={() => editor.chain().focus().rejectAllAiChanges().run()}
          >
            <X className="size-3" /> Reject all
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-6 gap-1 px-2 text-xs"
            onClick={() => editor.chain().focus().acceptAllAiChanges().run()}
          >
            <Check className="size-3" /> Accept all
          </Button>
        </div>
      </div>

      <div className="max-h-40 space-y-1 overflow-y-auto px-2 pb-2">
        {changes.map((change) => (
          <div
            key={change.changeId}
            className="flex items-start gap-2 rounded-md border bg-card px-2 py-1.5 text-xs"
          >
            <button
              type="button"
              onClick={() => jumpTo(change)}
              className="min-w-0 flex-1 space-y-0.5 text-left"
            >
              <span className="font-medium text-muted-foreground">
                {change.op ? opLabel[change.op] : "Edit"}
              </span>
              <SuggestionPreview change={change} />
            </button>
            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-6 text-destructive hover:text-destructive"
                aria-label="Reject change"
                title="Reject"
                onClick={() =>
                  editor.chain().focus().rejectAiChange(change.changeId).run()
                }
              >
                <X className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-6 text-emerald-600 hover:text-emerald-600"
                aria-label="Accept change"
                title="Accept"
                onClick={() =>
                  editor.chain().focus().acceptAiChange(change.changeId).run()
                }
              >
                <Check className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function SuggestionPreview({ change }: { change: PendingChange }) {
  const deleted = truncate(change.deletedText)
  const inserted = truncate(change.insertedText)
  return (
    <p className="truncate text-muted-foreground">
      {deleted && (
        <span className="text-destructive line-through">{deleted}</span>
      )}
      {deleted && inserted && <span className="px-1">→</span>}
      {inserted && <span className="text-emerald-600">{inserted}</span>}
      {!deleted && !inserted && <span>(formatting)</span>}
    </p>
  )
}

function truncate(text: string, max = 80): string {
  const t = text.replace(/\s+/g, " ").trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

function countWords(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

function Toolbar({ editor }: { editor: Editor | null }) {
  const setLink = useCallback(() => {
    if (!editor) return
    const prev = editor.getAttributes("link").href as string | undefined
    const url = window.prompt("Link URL", prev ?? "https://")
    if (url === null) return // cancelled
    if (url === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run()
      return
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run()
  }, [editor])

  if (!editor) return <div className="h-9 border-b" />
  return (
    // Single row that scrolls horizontally when it can't fit, rather than
    // wrapping into several rows and eating the writing surface on mobile.
    <div className="flex items-center gap-0.5 overflow-x-auto border-b px-2 py-1 [scrollbar-width:thin]">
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

      <ToolbarSep />

      <ToolbarButton
        active={editor.isActive("paragraph")}
        onClick={() => editor.chain().focus().setParagraph().run()}
        label="Paragraph"
      >
        <Pilcrow className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("heading", { level: 1 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        label="Heading 1"
      >
        <Heading1 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("heading", { level: 2 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        label="Heading 2"
      >
        <Heading2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("heading", { level: 3 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        label="Heading 3"
      >
        <Heading3 className="size-4" />
      </ToolbarButton>

      <ToolbarSep />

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
      <ToolbarButton
        active={editor.isActive("underline")}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        label="Underline"
      >
        <UnderlineIcon className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("strike")}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        label="Strikethrough"
      >
        <Strikethrough className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("highlight")}
        onClick={() => editor.chain().focus().toggleHighlight().run()}
        label="Highlight"
      >
        <Highlighter className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("code")}
        onClick={() => editor.chain().focus().toggleCode().run()}
        label="Inline code"
      >
        <Code className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("link")}
        onClick={setLink}
        label="Link"
      >
        <Link2 className="size-4" />
      </ToolbarButton>

      <ToolbarSep />

      <ToolbarButton
        active={editor.isActive("subscript")}
        onClick={() => editor.chain().focus().toggleSubscript().run()}
        label="Subscript"
      >
        <SubscriptIcon className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive("superscript")}
        onClick={() => editor.chain().focus().toggleSuperscript().run()}
        label="Superscript"
      >
        <SuperscriptIcon className="size-4" />
      </ToolbarButton>

      <ToolbarSep />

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
      <ToolbarButton
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        label="Divider"
      >
        <Minus className="size-4" />
      </ToolbarButton>

      <ToolbarSep />

      <ToolbarButton
        active={editor.isActive({ textAlign: "left" })}
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
        label="Align left"
      >
        <AlignLeft className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive({ textAlign: "center" })}
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
        label="Align center"
      >
        <AlignCenter className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        active={editor.isActive({ textAlign: "right" })}
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
        label="Align right"
      >
        <AlignRight className="size-4" />
      </ToolbarButton>
    </div>
  )
}

function ToolbarSep() {
  return <Separator orientation="vertical" className="mx-1 h-5 shrink-0" />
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
      className={cn(
        "size-7 shrink-0",
        active && "bg-accent text-accent-foreground"
      )}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {children}
    </Button>
  )
}

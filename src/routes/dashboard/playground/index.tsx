import { createFileRoute } from "@tanstack/react-router"
import { Bot } from "lucide-react"
import { useCallback, useRef, useState } from "react"
import { PageHeader } from "@/components/page-header"
import {
  type EditorSelectionSnapshot,
  SimpleEditor,
  type SimpleEditorRef,
} from "@/components/tiptap/simple-editor"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { ChatPanel } from "./-components/chat-panel"

export const Route = createFileRoute("/dashboard/playground/")({
  component: PlaygroundPage,
})

function PlaygroundPage() {
  const [editorContent, setEditorContent] = useState<string>("")
  const [selection, setSelection] = useState<EditorSelectionSnapshot | null>(
    null
  )
  const editorRef = useRef<SimpleEditorRef>(null)

  const hasSelection = Boolean(
    selection && !selection.isEmpty && selection.text
  )

  const handleApplyProofread = useCallback(
    ({
      html,
      scope,
      range,
      changes,
    }: {
      html: string
      scope: "selection" | "document"
      range?: { from: number; to: number }
      changes?: Array<{ oldText: string; newText: string }>
    }) => {
      return (
        editorRef.current?.applyProofread({ html, scope, range, changes }) ??
        false
      )
    },
    []
  )

  const headerActions = (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Bot className="size-3.5" />
      <span className="hidden sm:inline">gpt-4o-mini</span>
      {hasSelection && (
        <Badge variant="secondary" className="text-[0.65rem]">
          Selection active
        </Badge>
      )}
    </div>
  )

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <PageHeader title="Playground" actions={headerActions} />

      {/* Two-column layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Editor */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center gap-2 border-b bg-muted/30 px-4 py-2">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Editor
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <SimpleEditor
              ref={editorRef}
              className="h-full rounded-none border-0 shadow-none ring-0 has-[.ProseMirror-focused]:border-0 has-[.ProseMirror-focused]:ring-0"
              onChange={setEditorContent}
              onSelectionChange={setSelection}
              placeholder="Start writing here… The AI on the right has access to your content."
            />
          </div>
        </div>

        <Separator orientation="vertical" className="shrink-0" />

        {/* Right: AI Chat */}
        <div className="flex w-95 shrink-0 flex-col overflow-hidden xl:w-105">
          <div className="flex items-center gap-2 border-b bg-muted/30 px-4 py-2">
            <Bot className="size-3.5 text-muted-foreground" />
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              AI Chat
            </span>
            {hasSelection ? (
              <Badge
                variant="secondary"
                className="ml-auto px-1.5 py-0 text-[0.6rem]"
              >
                Selection in context
              </Badge>
            ) : (
              editorContent && (
                <Badge
                  variant="secondary"
                  className="ml-auto px-1.5 py-0 text-[0.6rem]"
                >
                  Document in context
                </Badge>
              )
            )}
          </div>
          <div className="flex flex-1 flex-col overflow-hidden">
            <ChatPanel
              context={editorContent || undefined}
              selection={hasSelection ? (selection ?? undefined) : undefined}
              onApplyProofread={handleApplyProofread}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

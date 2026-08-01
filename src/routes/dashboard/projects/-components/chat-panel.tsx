import { useChat } from "@ai-sdk/react"
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query"
import { DefaultChatTransport, type ToolUIPart } from "ai"
import { BookIcon, MessagesSquare, PencilLine, Quote } from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation"
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message"
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputProvider,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input"
import {
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
} from "@/components/ai-elements/sources"
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool"
import type { GroundingMode } from "@/db/schema/app"
import {
  CHAT_MODES,
  type ChatMode,
  type ChatUIMessage,
  type EditDocumentInput,
  type EditorContext,
  formatLocator,
  type InsertCitationOutput,
  MODE_LABELS,
  type SourceData,
} from "@/lib/chat-types"
import {
  messageKeys,
  messagesQueryOptions,
  referenceKeys,
  sectionKeys,
} from "@/lib/queries"
import type { SectionDetail } from "@/server/sections"
import {
  beginStreamingEdit,
  captureEditorContext,
  finishStreamingEdit,
  insertCitationIntoEditor,
  pushStreamingEditHtml,
  type StreamingEdit,
  useEditorBridge,
} from "./editor-bridge"

export function ChatPanel({
  projectId,
  groundingMode,
}: {
  projectId: string
  groundingMode: GroundingMode
}) {
  const queryClient = useQueryClient()
  const { editorRef, activeSectionId } = useEditorBridge()
  const { data: initialMessages } = useSuspenseQuery(
    messagesQueryOptions(projectId)
  )
  const [text, setText] = useState<string>("")
  const [mode, setMode] = useState<ChatMode>("qa")

  const transport = useMemo(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: "/api/chat",
        // Send only the new message + routing info; the server loads history
        // from the DB and re-retrieves fresh context each turn.
        prepareSendMessagesRequest: ({ messages, body }) => ({
          body: {
            message: messages[messages.length - 1],
            projectId,
            mode: (body?.mode as ChatMode) ?? "qa",
            activeSectionId: (body?.activeSectionId as string | null) ?? null,
            editorContext:
              (body?.editorContext as EditorContext | null) ?? null,
          },
        }),
      }),
    [projectId]
  )

  // In-flight `editDocument` streams, keyed by the server's changeId. Each holds
  // its open StreamingEdit and the HTML accumulated from the deltas so far.
  const editStreams = useRef<
    Map<string, { edit: StreamingEdit; html: string }>
  >(new Map())

  const { messages, sendMessage, status, error } = useChat<ChatUIMessage>({
    id: projectId,
    messages: initialMessages,
    transport,
    // Editor mutations arrive as transient data parts (AI SDK "Streaming Custom
    // Data") and are applied here once, in order — never persisted, so they
    // don't replay on reload (the resulting suggestion is saved in the document).
    onData: (dataPart) => {
      const editor = editorRef.current
      if (!editor) return

      if (dataPart.type === "data-applyCitation") {
        const { referenceId, citationKey, label } = dataPart.data
        insertCitationIntoEditor(editor, { referenceId, citationKey, label })
        return
      }

      // editDocument streams as start → deltas → end (see streamEditToClient).
      if (dataPart.type === "data-editStream") {
        const { changeId, op, phase, html } = dataPart.data
        const streams = editStreams.current
        if (phase === "start") {
          const edit = beginStreamingEdit(editor, op)
          if (edit) streams.set(changeId, { edit, html: "" })
        } else if (phase === "delta") {
          const entry = streams.get(changeId)
          if (!entry) return
          entry.html += html
          pushStreamingEditHtml(editor, entry.edit, entry.html)
        } else {
          const entry = streams.get(changeId)
          if (!entry) return
          finishStreamingEdit(editor, entry.edit)
          streams.delete(changeId)
        }
      }
    },
    // Persisted server-side; mark the cache stale so a later load refetches.
    // References may have changed too (the assistant's addReference tool), so
    // refresh the References panel + bibliography preview.
    onFinish: () => {
      queryClient.invalidateQueries({ queryKey: messageKeys.list(projectId) })
      queryClient.invalidateQueries({ queryKey: referenceKeys.all })
    },
  })

  const busy = status === "submitted" || status === "streaming"

  const handleSubmit = (message: PromptInputMessage) => {
    const value = message.text.trim()
    if (!value || busy) return
    // Snapshot the live editor (unsaved text + current selection) so the agent
    // reads the document the user is looking at, not just the saved version.
    const title = activeSectionId
      ? (queryClient.getQueryData<SectionDetail>(
          sectionKeys.detail(activeSectionId)
        )?.title ?? null)
      : null
    const editorContext = captureEditorContext(
      editorRef.current,
      activeSectionId,
      title
    )
    sendMessage(
      { text: value },
      { body: { mode, activeSectionId, editorContext } }
    )
    setText("")
  }

  const handleTextChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      setText(event.target.value)
    },
    []
  )

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <Conversation className="flex-1">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<MessagesSquare className="size-6" />}
              title="Ask your sources"
              description="Answers are grounded in this project's corpus and cite the passages they draw on."
            />
          ) : (
            messages.map((message) => (
              <ChatMessage key={message.id} message={message} />
            ))
          )}
          {busy && <PendingIndicator messages={messages} />}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {error && (
        <p className="px-4 pb-2 text-xs text-destructive">
          Something went wrong generating a reply. Try again.
        </p>
      )}

      <PromptInputProvider>
        <PromptInput onSubmit={handleSubmit} className="m-3 rounded-xl">
          <PromptInputBody>
            <PromptInputTextarea
              placeholder={
                groundingMode === "strict"
                  ? "Ask a question — answered only from your sources…"
                  : "Ask, brainstorm, or explore your sources…"
              }
              onChange={handleTextChange}
              value={text}
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              <PromptInputSelect
                value={mode}
                onValueChange={(v) => setMode(v as ChatMode)}
              >
                <PromptInputSelectTrigger>
                  <PromptInputSelectValue />
                </PromptInputSelectTrigger>
                <PromptInputSelectContent>
                  {CHAT_MODES.map((m) => (
                    <PromptInputSelectItem key={m} value={m}>
                      {MODE_LABELS[m]}
                    </PromptInputSelectItem>
                  ))}
                </PromptInputSelectContent>
              </PromptInputSelect>
            </PromptInputTools>
            <PromptInputSubmit
              status={status}
              disabled={!text.trim() || busy}
            />
          </PromptInputFooter>
        </PromptInput>
      </PromptInputProvider>
    </div>
  )
}

function ChatMessage({ message }: { message: ChatUIMessage }) {
  const sources = collectSources(message)
  return (
    <Message from={message.role}>
      <MessageContent>
        {message.role === "assistant" && sources.length > 0 && (
          <Sources>
            <SourcesTrigger count={sources.length} />
            <SourcesContent>
              {sources.map((source) => (
                <SourceRow key={source.chunkId} source={source} />
              ))}
            </SourcesContent>
          </Sources>
        )}
        {message.parts.map((part, i) => {
          const key = `${message.id}-${i}`
          if (part.type === "text") {
            return <MessageResponse key={key}>{part.text}</MessageResponse>
          }
          if (isToolPart(part.type)) {
            return <ToolCallView key={key} part={part as ToolUIPart} />
          }
          return null
        })}
      </MessageContent>
    </Message>
  )
}

/** Unique sources on a message, ordered by their [n] citation marker. */
function collectSources(message: ChatUIMessage): SourceData[] {
  const seen = new Map<number, SourceData>()
  for (const part of message.parts) {
    if (part.type === "data-source" && !seen.has(part.data.citation)) {
      seen.set(part.data.citation, part.data)
    }
  }
  return [...seen.values()].sort((a, b) => a.citation - b.citation)
}

function SourceRow({ source }: { source: SourceData }) {
  const locator = formatLocator(source.locator)
  const label = `[${source.citation}] ${source.resourceTitle}${
    locator ? ` · ${locator}` : ""
  }`
  if (source.sourceUrl) {
    return (
      <Source href={source.sourceUrl} title={source.resourceTitle}>
        <BookIcon className="size-3.5 shrink-0" />
        <span className="font-medium">{label}</span>
      </Source>
    )
  }
  // No external URL (PDF/DOCX): show the passage as a non-link with a snippet.
  return (
    <div className="flex items-start gap-2" title={source.snippet}>
      <BookIcon className="mt-0.5 size-3.5 shrink-0" />
      <span className="font-medium">{label}</span>
    </div>
  )
}

function isToolPart(type: string): boolean {
  return type.startsWith("tool-") || type === "dynamic-tool"
}

/** Dispatches a tool part to the right compact renderer. */
function ToolCallView({ part }: { part: ToolUIPart }) {
  if (part.type === "tool-editDocument") return <EditToolCall part={part} />
  if (part.type === "tool-insertCitation")
    return <CitationToolCall part={part} />
  if (part.type === "tool-searchResources")
    return <SearchToolCall part={part} />
  return <GenericToolCall part={part} />
}

/** Compact affordance for an inserted in-text citation. */
function CitationToolCall({ part }: { part: ToolUIPart }) {
  const out = part.output as InsertCitationOutput | undefined
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
      <Quote className="size-3.5 shrink-0" />
      <span>
        {out?.applied
          ? `Inserted citation ${out.label ? `(${out.label})` : ""}`
          : (out?.note ?? "Inserting citation…")}
      </span>
    </div>
  )
}

/** Renders a searchResources retrieval call as a collapsible Tool (collapsed). */
function SearchToolCall({ part }: { part: ToolUIPart }) {
  const count = (part.output as { results?: unknown[] } | undefined)?.results
    ?.length
  return (
    <Tool>
      <ToolHeader type={part.type} state={part.state} />
      <ToolContent>
        <ToolInput input={part.input} />
        <ToolOutput
          output={
            count == null ? undefined : (
              <span className="text-muted-foreground">
                {count} passage{count === 1 ? "" : "s"} retrieved
              </span>
            )
          }
          errorText={part.errorText}
        />
      </ToolContent>
    </Tool>
  )
}

/** Compact, proposed-edit affordance shown inline with the assistant turn. */
function EditToolCall({ part }: { part: ToolUIPart }) {
  const input = part.input as EditDocumentInput | undefined
  const proposed = part.state === "output-available"
  const opLabel: Record<EditDocumentInput["op"], string> = {
    replaceSelection: "Replaced selection",
    insertAtEnd: "Added to section",
    replaceDocument: "Rewrote section",
  }
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
      <PencilLine className="size-3.5 shrink-0" />
      <span>
        {input ? opLabel[input.op] : "Editing document"}
        {proposed ? " · proposed — review in the editor" : "…"}
      </span>
    </div>
  )
}

/** Fallback renderer for read-only editor tools (readOutline / readSection). */
function GenericToolCall({ part }: { part: ToolUIPart }) {
  return (
    <Tool>
      <ToolHeader type={part.type} state={part.state} />
      <ToolContent>
        <ToolInput input={part.input} />
        <ToolOutput output={part.output as never} errorText={part.errorText} />
      </ToolContent>
    </Tool>
  )
}

function PendingIndicator({ messages }: { messages: ChatUIMessage[] }) {
  // Only show the standalone dots before the assistant message starts streaming.
  const last = messages[messages.length - 1]
  if (last?.role === "assistant") return null
  return (
    <div className="flex items-center gap-1.5 text-muted-foreground">
      <span className="size-2 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
      <span className="size-2 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
      <span className="size-2 animate-bounce rounded-full bg-current" />
    </div>
  )
}

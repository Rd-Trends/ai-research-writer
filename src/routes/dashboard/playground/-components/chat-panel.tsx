import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, type UIMessage } from "ai"
import {
  ArrowUp,
  Bot,
  Check,
  Loader2,
  PencilLine,
  RotateCcw,
  Square,
  User,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { EditorSelectionSnapshot } from "@/components/tiptap/simple-editor"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

type ChatPanelProps = {
  /** Optional context (e.g. current editor content) sent with each message */
  context?: string
  selection?: EditorSelectionSnapshot
  onApplyProofread?: (payload: {
    html: string
    scope: "selection" | "document"
    range?: { from: number; to: number }
    changes?: Array<{ oldText: string; newText: string }>
  }) => boolean
}

type ProofreadToolOutput = {
  applied: boolean
  appliedScope: "selection" | "document"
  instructions: string
  range?: { from: number; to: number }
  revisedHtml: string
  changes: Array<{ oldText: string; newText: string }>
  summary: string
}

type ToolPart = Extract<UIMessage["parts"][number], { type: `tool-${string}` }>

type ProofreadToolPart = ToolPart & {
  type: "tool-proofreadEditor"
  input?: {
    scope: "selection" | "document"
    instructions: string
  }
  output?: ProofreadToolOutput
  errorText?: string
}

function isProofreadToolPart(
  part: UIMessage["parts"][number]
): part is ProofreadToolPart {
  return part.type === "tool-proofreadEditor"
}

export function ChatPanel({
  context,
  selection,
  onApplyProofread,
}: ChatPanelProps) {
  const [input, setInput] = useState("")
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const contextRef = useRef(context)
  const selectionRef = useRef(selection)
  const appliedToolCallsRef = useRef(new Set<string>())

  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: () => ({
        context: contextRef.current,
        selection: selectionRef.current,
      }),
    }),
  })

  const isStreaming = status === "streaming" || status === "submitted"

  useEffect(() => {
    contextRef.current = context
  }, [context])

  useEffect(() => {
    selectionRef.current = selection
  }, [selection])

  // Auto-scroll to bottom when messages update
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, status])

  useEffect(() => {
    if (!onApplyProofread) return

    for (const message of messages) {
      if (message.role !== "assistant") continue

      for (const part of message.parts) {
        if (!isProofreadToolPart(part)) continue
        if (part.state !== "output-available" || !part.output) continue
        if (appliedToolCallsRef.current.has(part.toolCallId)) continue

        appliedToolCallsRef.current.add(part.toolCallId)

        if (!part.output.applied) continue

        // Defer the editor mutation out of React's commit phase.
        // ReactMarkViewRenderer calls flushSync internally; triggering it
        // from inside useEffect (commit phase) produces a console warning.
        // queueMicrotask runs after the commit finishes but before the next
        // paint, so there is no visible delay.
        const payload = {
          html: part.output.revisedHtml,
          scope: part.output.appliedScope,
          range: part.output.range,
          changes: part.output.changes,
        }
        queueMicrotask(() => onApplyProofread(payload))
      }
    }
  }, [messages, onApplyProofread])

  function handleSubmit() {
    const text = input.trim()
    if (!text || isStreaming) return
    setInput("")
    sendMessage({ text })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  // Auto-resize textarea
  function handleInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value)
    const el = e.target
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }

  return (
    <div className="flex h-full flex-col">
      {/* Messages area */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Bot className="size-5" />
            </div>
            <div>
              <p className="text-sm font-medium">AI Writing Assistant</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Ask me to proofread the selection or the whole draft.
              </p>
            </div>
            <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
              {getSuggestions(Boolean(selection && !selection.isEmpty)).map(
                (suggestion) => (
                  <button
                    type="button"
                    key={suggestion}
                    onClick={() => {
                      setInput(suggestion)
                      textareaRef.current?.focus()
                    }}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-primary/30 hover:bg-muted hover:text-foreground"
                  >
                    {suggestion}
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}

        {isStreaming && messages[messages.length - 1]?.role === "user" && (
          <div className="flex items-start gap-3">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Bot className="size-3.5" />
            </div>
            <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm bg-muted px-3 py-2.5">
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Thinking…</span>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <strong>Error:</strong> {error.message}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div className="shrink-0 border-t bg-background px-4 py-3">
        <div className="relative flex items-end gap-2 rounded-2xl border border-input bg-background shadow-xs transition-[border-color] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            placeholder="Ask the AI anything…"
            rows={1}
            className="min-h-0 flex-1 resize-none border-0 bg-transparent py-3 pr-2 pl-4 text-sm shadow-none focus-visible:ring-0"
            style={{ height: "auto" }}
          />
          <div className="flex shrink-0 items-center gap-1 pr-2 pb-2">
            {isStreaming ? (
              <Button
                size="icon"
                variant="ghost"
                className="size-8 rounded-xl text-muted-foreground hover:text-foreground"
                onClick={stop}
                title="Stop generating"
              >
                <Square className="size-3.5 fill-current" />
              </Button>
            ) : (
              <Button
                size="icon"
                className="size-8 rounded-xl"
                onClick={handleSubmit}
                disabled={!input.trim()}
                title="Send message"
              >
                <ArrowUp className="size-3.5" />
              </Button>
            )}
          </div>
        </div>

        {messages.length > 0 && !isStreaming && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => sendMessage({ text: "" })}
              className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <RotateCcw className="size-3" />
              Regenerate
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function MessageBubble({ message }: { message: UIMessage }) {
  const isUser = message.role === "user"

  const textContent = message.parts
    .filter((p) => p.type === "text")
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("")

  const proofreadParts = message.parts.filter(isProofreadToolPart)

  if (!textContent && proofreadParts.length === 0) return null

  return (
    <div className={cn("flex items-start gap-3", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full",
          isUser
            ? "bg-primary text-primary-foreground"
            : "bg-primary/10 text-primary"
        )}
      >
        {isUser ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
      </div>
      <div
        className={cn("flex max-w-[80%] flex-col gap-2", isUser && "items-end")}
      >
        {proofreadParts.map((part) => (
          <ProofreadToolCard key={part.toolCallId} part={part} />
        ))}
        {textContent ? (
          <div
            className={cn(
              "rounded-2xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap",
              isUser
                ? "rounded-tr-sm bg-primary text-primary-foreground"
                : "rounded-tl-sm bg-muted text-foreground"
            )}
          >
            {textContent}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ProofreadToolCard({ part }: { part: ProofreadToolPart }) {
  switch (part.state) {
    case "input-streaming":
      return (
        <div className="rounded-2xl rounded-tl-sm border bg-background px-3 py-2 text-xs text-muted-foreground">
          Preparing proofreading request…
        </div>
      )
    case "input-available":
      return (
        <div className="rounded-2xl rounded-tl-sm border bg-background px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <PencilLine className="size-3.5" />
            <span>
              Proofreading{" "}
              {part.input?.scope === "selection" ? "selection" : "document"}…
            </span>
          </div>
        </div>
      )
    case "output-error":
      return (
        <div className="rounded-2xl rounded-tl-sm border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          Proofreading failed: {part.errorText ?? "Unknown error"}
        </div>
      )
    case "output-available":
      return (
        <div className="rounded-2xl rounded-tl-sm border bg-background px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2 text-foreground">
            <Check className="size-3.5 text-primary" />
            <span>
              Proofread{" "}
              {part.output?.appliedScope === "selection"
                ? "selection"
                : "document"}
            </span>
          </div>
          <p className="mt-1">{part.output?.summary}</p>
        </div>
      )
  }
}

function getSuggestions(hasSelection: boolean) {
  return hasSelection
    ? [
        "Proofread the selected section and fix grammar only",
        "Polish the selected section for clarity and flow",
        "Explain the changes you make to this selection",
      ]
    : [
        "Proofread the whole draft and fix grammar",
        "Tighten the writing across the whole document",
        "Summarize the key points of my document",
      ]
}

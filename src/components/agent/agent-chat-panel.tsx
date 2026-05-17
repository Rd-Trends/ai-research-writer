import { Bot, Send, Wrench } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface AgentChatPanelProps {
  contextLabel: string
  inputPlaceholder?: string
  onSend?: (message: string) => void
}

export function AgentChatPanel({
  contextLabel,
  inputPlaceholder,
  onSend,
}: AgentChatPanelProps) {
  const [message, setMessage] = useState("")
  const placeholder = inputPlaceholder ?? `Ask about ${contextLabel}…`

  function handleSend() {
    const trimmed = message.trim()
    if (!trimmed) return
    onSend?.(trimmed)
    setMessage("")
  }

  return (
    <aside className="flex h-full w-full flex-col border-l border-border bg-muted/20">
      <Tabs defaultValue="agent" className="flex h-full flex-col gap-0">
        <div className="border-b border-border px-4 py-3">
          <p className="mb-3 text-[0.65rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
            Assistant
          </p>
          <TabsList className="w-full">
            <TabsTrigger value="agent" className="flex-1 gap-1.5">
              <Bot className="size-3.5" />
              Agent
            </TabsTrigger>
            <TabsTrigger value="tools" className="flex-1 gap-1.5">
              <Wrench className="size-3.5" />
              Tools
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="agent"
          className="flex min-h-0 flex-1 flex-col gap-0 p-0"
        >
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4">
              <div className="rounded-xl border border-dashed border-border bg-background/80 p-4">
                <p className="text-sm font-medium">AI co-author</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Chat with your research assistant about{" "}
                  <span className="font-medium text-foreground">
                    {contextLabel}
                  </span>
                  . Responses will be grounded in your uploaded sources once
                  connected.
                </p>
              </div>
            </div>

            <div className="border-t border-border p-4">
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={placeholder}
                className="min-h-24 resize-none"
              />
              <Button
                type="button"
                className="mt-2 w-full"
                disabled={!message.trim()}
                onClick={handleSend}
              >
                <Send className="size-3.5" />
                Send message
              </Button>
              <p className="mt-2 text-center text-[0.7rem] text-muted-foreground">
                Streaming responses coming soon
              </p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tools" className="flex-1 p-4">
          <div className="rounded-xl border border-dashed border-border bg-background/80 p-4">
            <p className="text-sm font-medium">Agent tools</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Citation lookup, outline generation, and section revision tools
              will appear here.
            </p>
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  )
}

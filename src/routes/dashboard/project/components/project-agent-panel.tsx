import { AgentChatPanel } from "@/components/agent/agent-chat-panel"

interface ProjectAgentPanelProps {
  activeChapterTitle: string
}

export function ProjectAgentPanel({
  activeChapterTitle,
}: ProjectAgentPanelProps) {
  return <AgentChatPanel contextLabel={activeChapterTitle} />
}

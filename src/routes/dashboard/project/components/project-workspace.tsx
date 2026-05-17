import { DocumentEditor } from "@/components/editor/document-editor"
import { useProjectWorkspace } from "../hooks/use-project-workspace"
import { ChapterSidebar } from "./chapter-sidebar"
import { ProjectAgentPanel } from "./project-agent-panel"

export function ProjectWorkspace() {
  const {
    chapters,
    activeChapterId,
    activeChapter,
    setActiveChapterId,
    updateChapterContent,
  } = useProjectWorkspace()

  if (!activeChapter) {
    return null
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-[240px_1fr_360px]">
        <ChapterSidebar
          chapters={chapters}
          activeChapterId={activeChapterId}
          onSelectChapter={setActiveChapterId}
        />

        <DocumentEditor
          key={activeChapterId}
          documentId={activeChapterId}
          title={activeChapter.title}
          content={activeChapter.content}
          onUpdate={(html) => updateChapterContent(activeChapterId, html)}
        />

        <div className="hidden min-h-0 lg:flex">
          <ProjectAgentPanel activeChapterTitle={activeChapter.title} />
        </div>
      </div>
    </div>
  )
}

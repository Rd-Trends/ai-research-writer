import { useProjectWorkspace } from "../hooks/use-project-workspace"
import { AgentPanel } from "./agent-panel"
import { ChapterSidebar } from "./chapter-sidebar"
import { DocumentEditor } from "./document-editor"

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
          chapterId={activeChapterId}
          chapterTitle={activeChapter.title}
          content={activeChapter.content}
          onUpdate={(html) => updateChapterContent(activeChapterId, html)}
        />

        <div className="hidden min-h-0 lg:flex">
          <AgentPanel activeChapterTitle={activeChapter.title} />
        </div>
      </div>
    </div>
  )
}

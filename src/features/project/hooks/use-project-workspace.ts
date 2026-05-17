import { useCallback, useMemo, useState } from "react"
import { DEFAULT_CHAPTERS } from "../constants"
import type { Chapter } from "../types"

export function useProjectWorkspace() {
  const [chapters, setChapters] = useState<Chapter[]>(DEFAULT_CHAPTERS)
  const [activeChapterId, setActiveChapterId] = useState(
    DEFAULT_CHAPTERS[0]?.id ?? ""
  )

  const activeChapter = useMemo(
    () => chapters.find((chapter) => chapter.id === activeChapterId),
    [chapters, activeChapterId]
  )

  const updateChapterContent = useCallback((id: string, content: string) => {
    setChapters((prev) =>
      prev.map((chapter) =>
        chapter.id === id ? { ...chapter, content } : chapter
      )
    )
  }, [])

  return {
    chapters,
    activeChapterId,
    activeChapter,
    setActiveChapterId,
    updateChapterContent,
  }
}

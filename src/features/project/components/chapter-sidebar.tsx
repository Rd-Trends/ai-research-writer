import { cn } from "@/lib/utils"
import type { Chapter } from "../types"

interface ChapterSidebarProps {
  chapters: Chapter[]
  activeChapterId: string
  onSelectChapter: (id: string) => void
}

export function ChapterSidebar({
  chapters,
  activeChapterId,
  onSelectChapter,
}: ChapterSidebarProps) {
  return (
    <aside className="flex max-h-52 shrink-0 flex-col border-b border-border bg-muted/20 lg:max-h-none lg:h-full lg:border-b-0 lg:border-r">
      <div className="border-b border-border px-4 py-3">
        <p className="text-[0.65rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
          Chapters
        </p>
        <p className="text-sm font-medium">Document outline</p>
      </div>

      <nav
        className="flex-1 overflow-x-auto overflow-y-auto p-2 lg:overflow-x-hidden"
        aria-label="Chapters"
      >
        <ul className="flex gap-2 lg:flex-col lg:gap-1">
          {chapters.map((chapter) => {
            const isActive = chapter.id === activeChapterId
            return (
              <li key={chapter.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  onClick={() => onSelectChapter(chapter.id)}
                  className={cn(
                    "flex w-44 items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors lg:w-full",
                    isActive
                      ? "bg-background font-medium text-foreground shadow-sm ring-1 ring-border"
                      : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
                  )}
                  aria-current={isActive ? "true" : undefined}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-medium",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {chapter.number}
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    {chapter.title}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}

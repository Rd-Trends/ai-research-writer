import { useSuspenseQuery } from "@tanstack/react-query"
import {
  BookMarked,
  ChevronsRight,
  Library,
  ListTree,
  MessagesSquare,
  PanelLeftClose,
  Sparkles,
} from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { Project } from "@/db/schema/app"
import { sectionsQueryOptions } from "@/lib/queries"
import { cn } from "@/lib/utils"
import { ChatPanel } from "./chat-panel"
import { DocumentEditor } from "./document-editor"
import { useEditorBridge } from "./editor-bridge"
import { ReferencesPanel } from "./references-panel"
import { SectionTree } from "./section-tree"
import { SourcesPanel } from "./sources-panel"

type NavTab = "sections" | "sources" | "references"

/**
 * Document-centric workspace (PRD §5.3, alternate layout). Mirrors a familiar
 * word processor: a left navigation drawer (sections / sources / references),
 * the editor as the central writing surface, and the assistant docked on the
 * right with its own header. Both side rails collapse so the page can be a
 * focused canvas, and they overlay the editor below `lg` so the same layout
 * works on small screens. The classic resizable Workspace stays available via
 * the header toggle — this is an additive view, not a replacement.
 */
export function DocumentWorkspace({ project }: { project: Project }) {
  const { data: sections } = useSuspenseQuery(sectionsQueryOptions(project.id))
  const { activeSectionId, setActiveSectionId } = useEditorBridge()
  const hasTree = project.type !== "freeform"
  const hasReferences = project.type === "research"

  const [navTab, setNavTab] = useState<NavTab>(hasTree ? "sections" : "sources")
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [chatOpen, setChatOpen] = useState(true)

  // Keep a valid section selected (matches the classic Workspace behaviour).
  useEffect(() => {
    const stillExists =
      activeSectionId && sections.some((s) => s.id === activeSectionId)
    if (!stillExists) setActiveSectionId(sections[0]?.id ?? null)
  }, [sections, activeSectionId, setActiveSectionId])

  // On small screens the rails overlay the editor, so start them closed to keep
  // the writing surface front and centre.
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      setOutlineOpen(false)
      setChatOpen(false)
    }
  }, [])

  const navItems: { id: NavTab; label: string; icon: typeof Library }[] = [
    ...(hasTree
      ? [{ id: "sections" as const, label: "Sections", icon: ListTree }]
      : []),
    { id: "sources" as const, label: "Sources", icon: Library },
    ...(hasReferences
      ? [{ id: "references" as const, label: "References", icon: BookMarked }]
      : []),
  ]

  const selectNav = (id: NavTab) => {
    if (outlineOpen && navTab === id) {
      setOutlineOpen(false)
      return
    }
    setNavTab(id)
    setOutlineOpen(true)
  }

  const activeSection = sections.find((s) => s.id === activeSectionId)
  const overlayOpen = outlineOpen || chatOpen

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card">
      <div className="relative flex min-h-0 flex-1">
        {/* Left activity rail — switches the outline drawer's tab. */}
        <div className="z-40 flex w-11 shrink-0 flex-col items-center gap-1 border-r bg-muted/40 py-2">
          {navItems.map((item) => (
            <Tooltip key={item.id}>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                      "size-9 text-muted-foreground",
                      outlineOpen &&
                        navTab === item.id &&
                        "bg-primary/10 text-primary hover:bg-primary/15"
                    )}
                    aria-label={item.label}
                    onClick={() => selectNav(item.id)}
                  />
                }
              >
                <item.icon className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          ))}
        </div>

        {/* Backdrop for the overlaying rails on small screens. */}
        {overlayOpen && (
          <button
            type="button"
            aria-label="Close panels"
            className="absolute inset-0 z-20 bg-foreground/20 lg:hidden"
            onClick={() => {
              setOutlineOpen(false)
              setChatOpen(false)
            }}
          />
        )}

        {/* Outline drawer — sections / sources / references. */}
        {outlineOpen && (
          <aside className="z-30 flex w-64 shrink-0 flex-col border-r bg-card max-lg:absolute max-lg:inset-y-0 max-lg:left-11 max-lg:w-72 max-lg:shadow-xl">
            <div className="flex h-10 shrink-0 items-center justify-between border-b px-3">
              <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {navItems.find((n) => n.id === navTab)?.label}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                aria-label="Hide panel"
                title="Hide panel"
                onClick={() => setOutlineOpen(false)}
              >
                <PanelLeftClose className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {navTab === "sections" && hasTree && (
                <SectionTree projectId={project.id} sections={sections} />
              )}
              {navTab === "sources" && <SourcesPanel projectId={project.id} />}
              {navTab === "references" && hasReferences && (
                <ReferencesPanel projectId={project.id} />
              )}
            </div>
          </aside>
        )}

        {/* Central writing surface, presented as a page on a canvas. */}
        <main className="flex min-w-0 flex-1 flex-col bg-muted/30">
          <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col border-x bg-card shadow-sm">
            <DocumentEditor projectId={project.id} />
          </div>
        </main>

        {/* Assistant dock with its own header. */}
        {chatOpen ? (
          <aside className="z-30 flex w-[360px] shrink-0 flex-col border-l bg-card max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:w-[88%] max-lg:max-w-sm max-lg:shadow-xl">
            <div className="flex h-10 shrink-0 items-center justify-between border-b px-3">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Sparkles className="size-4 text-primary" />
                AI Chat
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                aria-label="Hide assistant"
                title="Hide assistant"
                onClick={() => setChatOpen(false)}
              >
                <ChevronsRight className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <ChatPanel
                projectId={project.id}
                groundingMode={project.groundingMode}
              />
            </div>
          </aside>
        ) : (
          <div className="flex w-11 shrink-0 flex-col items-center border-l bg-muted/40 py-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9 text-muted-foreground"
                    aria-label="Show assistant"
                    onClick={() => setChatOpen(true)}
                  />
                }
              >
                <MessagesSquare className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="left">AI Chat</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>

      <StatusBar
        sectionCount={sections.length}
        activeTitle={activeSection?.title}
        hasActive={activeSection !== undefined}
        project={project}
      />
    </div>
  )
}

function StatusBar({
  sectionCount,
  activeTitle,
  hasActive,
  project,
}: {
  sectionCount: number
  activeTitle: string | null | undefined
  hasActive: boolean
  project: Project
}) {
  return (
    <div className="flex h-6 shrink-0 items-center justify-between border-t bg-muted/30 px-3 text-[0.7rem] text-muted-foreground">
      <span className="truncate">
        {hasActive ? activeTitle || "Untitled section" : "No section selected"}
      </span>
      <span className="shrink-0">
        {sectionCount} section{sectionCount === 1 ? "" : "s"}
        {project.type === "research" && project.referenceFormat
          ? ` · ${project.referenceFormat.toUpperCase()}`
          : ""}
      </span>
    </div>
  )
}

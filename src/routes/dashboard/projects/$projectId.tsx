import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  ArrowLeft,
  BookMarked,
  Columns2,
  Library,
  MessagesSquare,
  PanelsTopLeft,
} from "lucide-react"
import { useEffect, useState } from "react"
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
} from "react-resizable-panels"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { Project } from "@/db/schema/app"
import { useMediaQuery } from "@/hooks/use-mobile"
import {
  bibliographyQueryOptions,
  messagesQueryOptions,
  projectQueryOptions,
  resourcesQueryOptions,
  sectionsQueryOptions,
} from "@/lib/queries"
import { cn } from "@/lib/utils"
import type { OutlineNode } from "@/server/sections"
import { PageHeader } from "../-components/page-header"
import { ChatPanel } from "./-components/chat-panel"
import { DocumentEditor } from "./-components/document-editor"
import {
  EditorBridgeProvider,
  useEditorBridge,
} from "./-components/editor-bridge"
import { ExportMenu } from "./-components/export-menu"
import { ReferencesPanel } from "./-components/references-panel"
import { SectionTree } from "./-components/section-tree"
import { SourcesPanel } from "./-components/sources-panel"
import { DocumentWorkspace } from "./-components/workspace-document"

type DockView = "assistant" | "sources" | "references"

type LayoutMode = "document" | "classic"
const LAYOUT_KEY = "project-layout-mode"

export const Route = createFileRoute("/dashboard/projects/$projectId")({
  loader: async ({ context, params }) => {
    // Prefetch queries into the cache; components read them via hooks. Project
    // first so we know whether to prefetch the references bibliography (a
    // research-only panel that runs citeproc).
    const project = await context.queryClient.ensureQueryData(
      projectQueryOptions(params.projectId)
    )
    await Promise.all([
      context.queryClient.ensureQueryData(
        resourcesQueryOptions(params.projectId)
      ),
      context.queryClient.ensureQueryData(
        messagesQueryOptions(params.projectId)
      ),
      context.queryClient.ensureQueryData(
        sectionsQueryOptions(params.projectId)
      ),
      ...(project.type === "research"
        ? [
            context.queryClient.ensureQueryData(
              bibliographyQueryOptions(params.projectId)
            ),
          ]
        : []),
    ])
  },
  component: ProjectDetailPage,
})

function ProjectDetailPage() {
  const { projectId } = Route.useParams()
  const { data: project } = useSuspenseQuery(projectQueryOptions(projectId))
  const [layout, setLayout] = useState<LayoutMode>("document")

  // The classic (horizontal resizable) layout is unusable below `lg`: the
  // panels never stack and the drag handles are untouchable. Force the
  // document layout there regardless of the saved preference, and hide the
  // toggle so a user can't get stuck in the broken view on a phone/tablet.
  const isNarrow = useMediaQuery("(max-width: 1023px)")
  const effectiveLayout: LayoutMode = isNarrow ? "document" : layout

  // Restore the last-used layout once on the client (SSR-safe default above).
  useEffect(() => {
    const saved = window.localStorage.getItem(LAYOUT_KEY)
    if (saved === "document" || saved === "classic") setLayout(saved)
  }, [])

  const toggleLayout = () => {
    const next: LayoutMode = layout === "document" ? "classic" : "document"
    setLayout(next)
    window.localStorage.setItem(LAYOUT_KEY, next)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <PageHeader
        title={project.title}
        leading={
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            nativeButton={false}
            render={
              <Link to="/dashboard/projects" aria-label="Back to projects" />
            }
          >
            <ArrowLeft className="size-4" />
          </Button>
        }
        meta={
          <>
            <Badge variant="secondary">{project.type}</Badge>
            <Badge variant="outline">{project.groundingMode} grounding</Badge>
            {project.referenceFormat && (
              <Badge variant="outline">
                {project.referenceFormat.toUpperCase()}
              </Badge>
            )}
          </>
        }
        actions={
          <>
            {!isNarrow && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={
                        layout === "document"
                          ? "Switch to classic layout"
                          : "Switch to document layout"
                      }
                      onClick={toggleLayout}
                    />
                  }
                >
                  {layout === "document" ? (
                    <Columns2 className="size-4" />
                  ) : (
                    <PanelsTopLeft className="size-4" />
                  )}
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {layout === "document" ? "Classic layout" : "Document layout"}
                </TooltipContent>
              </Tooltip>
            )}
            <ExportMenu projectId={project.id} projectType={project.type} />
          </>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col px-4 py-4 sm:px-6">
        <EditorBridgeProvider>
          {effectiveLayout === "document" ? (
            <DocumentWorkspace project={project} />
          ) : (
            <Workspace project={project} />
          )}
        </EditorBridgeProvider>
      </div>
    </div>
  )
}

function Workspace({ project }: { project: Project }) {
  const { data: sections } = useSuspenseQuery(sectionsQueryOptions(project.id))
  const { activeSectionId, setActiveSectionId } = useEditorBridge()
  const hasTree = project.type !== "freeform"
  const hasReferences = project.type === "research"
  const [dockView, setDockView] = useState<DockView>("assistant")

  // Keep a valid section selected: pick the first when none is active (or the
  // active one was deleted).
  useEffect(() => {
    const stillExists =
      activeSectionId && sections.some((s) => s.id === activeSectionId)
    if (!stillExists) setActiveSectionId(sections[0]?.id ?? null)
  }, [sections, activeSectionId, setActiveSectionId])

  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: `project-workspace-${hasTree ? "tree" : "flat"}`,
    storage: typeof window !== "undefined" ? window.localStorage : undefined,
  })

  const activeSection = sections.find((s) => s.id === activeSectionId)

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card">
      <Group
        orientation="horizontal"
        className="min-h-0 flex-1"
        defaultLayout={defaultLayout}
        onLayoutChanged={onLayoutChanged}
      >
        {hasTree && (
          <>
            <Panel
              id="sections"
              defaultSize="20%"
              minSize="14%"
              maxSize="32%"
              collapsible
              className="min-h-0"
            >
              <SectionTree projectId={project.id} sections={sections} />
            </Panel>
            <PanelDivider />
          </>
        )}

        <Panel id="editor" minSize="30%" className="min-h-0">
          <DocumentEditor projectId={project.id} />
        </Panel>

        <PanelDivider />

        <Panel
          id="dock"
          defaultSize="28%"
          minSize="20%"
          maxSize="42%"
          collapsible
          className="min-h-0"
        >
          <div className="flex h-full min-h-0">
            <div className="min-h-0 flex-1 overflow-hidden">
              {dockView === "assistant" && (
                <ChatPanel
                  projectId={project.id}
                  groundingMode={project.groundingMode}
                />
              )}
              {dockView === "sources" && (
                <SourcesPanel projectId={project.id} />
              )}
              {dockView === "references" && hasReferences && (
                <ReferencesPanel projectId={project.id} />
              )}
            </div>
            <ActivityRail
              view={dockView}
              onChange={setDockView}
              hasReferences={hasReferences}
            />
          </div>
        </Panel>
      </Group>

      <StatusBar
        sections={sections}
        activeSection={activeSection}
        project={project}
      />
    </div>
  )
}

function PanelDivider() {
  return (
    <Separator className="group relative w-px shrink-0 bg-border outline-none">
      <div className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 transition-colors group-hover:bg-primary/40 group-focus-visible:bg-primary/60" />
    </Separator>
  )
}

function ActivityRail({
  view,
  onChange,
  hasReferences,
}: {
  view: DockView
  onChange: (view: DockView) => void
  hasReferences: boolean
}) {
  const items: { id: DockView; label: string; icon: typeof MessagesSquare }[] =
    [
      { id: "assistant", label: "Assistant", icon: MessagesSquare },
      { id: "sources", label: "Sources", icon: Library },
      ...(hasReferences
        ? [
            {
              id: "references" as const,
              label: "References",
              icon: BookMarked,
            },
          ]
        : []),
    ]

  return (
    <div className="flex w-10 shrink-0 flex-col items-center gap-1 border-l bg-muted/30 py-2">
      {items.map((item) => (
        <Tooltip key={item.id}>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "size-8 text-muted-foreground",
                  view === item.id &&
                    "bg-primary/10 text-primary hover:bg-primary/15"
                )}
                aria-label={item.label}
                onClick={() => onChange(item.id)}
              />
            }
          >
            <item.icon className="size-4" />
          </TooltipTrigger>
          <TooltipContent side="left">{item.label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

function StatusBar({
  sections,
  activeSection,
  project,
}: {
  sections: OutlineNode[]
  activeSection: OutlineNode | undefined
  project: Project
}) {
  return (
    <div className="flex h-6 shrink-0 items-center justify-between border-t bg-muted/30 px-3 text-[0.7rem] text-muted-foreground">
      <span className="truncate">
        {activeSection
          ? activeSection.title || "Untitled section"
          : "No section selected"}
      </span>
      <span className="shrink-0">
        {sections.length} section{sections.length === 1 ? "" : "s"}
        {project.type === "research" && project.referenceFormat
          ? ` · ${project.referenceFormat.toUpperCase()}`
          : ""}
      </span>
    </div>
  )
}

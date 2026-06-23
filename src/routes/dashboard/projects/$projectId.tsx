import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"
import { useEffect } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Project } from "@/db/schema/app"
import {
  bibliographyQueryOptions,
  messagesQueryOptions,
  projectQueryOptions,
  resourcesQueryOptions,
  sectionsQueryOptions,
} from "@/lib/queries"
import { PageHeader } from "../-components/page-header"
import { ChatPanel } from "./-components/chat-panel"
import { DocumentEditor } from "./-components/document-editor"
import {
  EditorBridgeProvider,
  useEditorBridge,
} from "./-components/editor-bridge"
import { ReferencesPanel } from "./-components/references-panel"
import { SectionTree } from "./-components/section-tree"
import { SourcesPanel } from "./-components/sources-panel"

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

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <PageHeader title={project.title} />
      <div className="flex flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            render={
              <Link to="/dashboard/projects" aria-label="Back to projects" />
            }
          >
            <ArrowLeft className="size-4" />
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{project.type}</Badge>
            <Badge variant="outline">{project.groundingMode} grounding</Badge>
            {project.referenceFormat && (
              <Badge variant="outline">
                {project.referenceFormat.toUpperCase()}
              </Badge>
            )}
          </div>
        </div>

        <EditorBridgeProvider>
          <Workspace project={project} />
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

  // Keep a valid section selected: pick the first when none is active (or the
  // active one was deleted).
  useEffect(() => {
    const stillExists =
      activeSectionId && sections.some((s) => s.id === activeSectionId)
    if (!stillExists) setActiveSectionId(sections[0]?.id ?? null)
  }, [sections, activeSectionId, setActiveSectionId])

  return (
    <div
      className={
        hasTree
          ? "grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)_minmax(360px,400px)]"
          : "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]"
      }
    >
      {hasTree && <SectionTree projectId={project.id} sections={sections} />}

      <DocumentEditor projectId={project.id} />

      <Tabs defaultValue="assistant" className="gap-3">
        <TabsList className="w-full">
          <TabsTrigger value="assistant" className="flex-1">
            Assistant
          </TabsTrigger>
          <TabsTrigger value="sources" className="flex-1">
            Sources
          </TabsTrigger>
          {hasReferences && (
            <TabsTrigger value="references" className="flex-1">
              References
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="assistant">
          <ChatPanel
            projectId={project.id}
            groundingMode={project.groundingMode}
          />
        </TabsContent>
        <TabsContent value="sources">
          <SourcesPanel projectId={project.id} />
        </TabsContent>
        {hasReferences && (
          <TabsContent value="references">
            <ReferencesPanel projectId={project.id} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

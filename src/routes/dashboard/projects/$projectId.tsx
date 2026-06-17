import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"
import { PageHeader } from "../-components/page-header"
import { SourcesPanel } from "./-components/sources-panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { projectQueryOptions, resourcesQueryOptions } from "@/lib/queries"

export const Route = createFileRoute("/dashboard/projects/$projectId")({
  loader: async ({ context, params }) => {
    // Prefetch both queries into the cache; components read them via hooks.
    await Promise.all([
      context.queryClient.ensureQueryData(
        projectQueryOptions(params.projectId)
      ),
      context.queryClient.ensureQueryData(
        resourcesQueryOptions(params.projectId)
      ),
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

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]">
          <div className="rounded-2xl border border-dashed p-8 text-sm text-muted-foreground">
            The writing surface and grounded chat arrive in the next milestones
            (M2–M3). For now, build this project&apos;s corpus on the right —
            every source you add is parsed, chunked, and embedded so the
            assistant can ground its answers in it.
          </div>

          <SourcesPanel projectId={project.id} />
        </div>
      </div>
    </div>
  )
}

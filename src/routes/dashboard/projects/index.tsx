import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { FileText, FlaskConical, Layers3, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import type { Project, ProjectType } from "@/db/schema/app"
import { projectKeys, projectsQueryOptions } from "@/lib/queries"
import { deleteProject } from "@/server/projects"
import { PageHeader } from "../-components/page-header"
import { NewProjectDialog } from "./-components/new-project-dialog"

export const Route = createFileRoute("/dashboard/projects/")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(projectsQueryOptions()),
  component: ProjectsPage,
})

const TYPE_META: Record<ProjectType, { label: string; icon: typeof FileText }> =
  {
    freeform: { label: "Free-form", icon: FileText },
    structured: { label: "Structured", icon: Layers3 },
    research: { label: "Research", icon: FlaskConical },
  }

function ProjectsPage() {
  const { data: projects } = useSuspenseQuery(projectsQueryOptions())
  const queryClient = useQueryClient()

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProject({ data: { id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.list() })
      toast.success("Project deleted.")
    },
    onError: () => toast.error("Could not delete project."),
  })

  const handleDelete = (project: Project) => {
    if (!confirm(`Delete "${project.title}"? This cannot be undone.`)) return
    deleteMutation.mutate(project.id)
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <PageHeader title="Projects" />
      <div className="flex flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Your projects
            </h2>
            <p className="text-sm text-muted-foreground">
              Each project keeps its own sources, chat, and writing surface.
            </p>
          </div>
          <NewProjectDialog
            trigger={(open) => (
              <Button onClick={open}>
                <Plus className="size-4" />
                New project
              </Button>
            )}
          />
        </div>

        {projects.length === 0 ? (
          <Empty className="rounded-2xl border border-dashed py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FlaskConical className="size-5" />
              </EmptyMedia>
              <EmptyTitle>No projects yet</EmptyTitle>
              <EmptyDescription>
                Create your first project to start adding sources and writing.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <NewProjectDialog
                trigger={(open) => (
                  <Button onClick={open}>
                    <Plus className="size-4" />
                    New project
                  </Button>
                )}
              />
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => {
              const meta = TYPE_META[project.type]
              const Icon = meta.icon
              return (
                <Card key={project.id} className="group relative">
                  <Link
                    to="/dashboard/projects/$projectId"
                    params={{ projectId: project.id }}
                    className="absolute inset-0 rounded-xl"
                    aria-label={`Open ${project.title}`}
                  />
                  <CardHeader>
                    <div className="mb-2 flex items-center justify-between">
                      <Badge variant="secondary" className="gap-1">
                        <Icon className="size-2.5" />
                        {meta.label}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="relative z-10 size-7 opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={() => handleDelete(project)}
                        aria-label="Delete project"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                    <CardTitle className="line-clamp-2">
                      {project.title}
                    </CardTitle>
                    <CardDescription>
                      {project.referenceFormat
                        ? `${project.referenceFormat.toUpperCase()} · ${project.groundingMode} grounding`
                        : `${project.groundingMode} grounding`}
                    </CardDescription>
                  </CardHeader>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

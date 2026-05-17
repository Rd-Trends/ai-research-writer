import { createFileRoute } from "@tanstack/react-router"
import { ProjectWorkspace } from "@/features/project/components/project-workspace"

export const Route = createFileRoute("/dashboard/project")({
  staticData: {
    dashboardTitle: "Project editor",
    dashboardSubtitle: "Write and refine your document",
    contentVariant: "flush" as const,
  },
  component: ProjectPage,
})

function ProjectPage() {
  return <ProjectWorkspace />
}

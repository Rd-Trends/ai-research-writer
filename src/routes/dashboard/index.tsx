import { createFileRoute } from "@tanstack/react-router"
import { Bot, Clock3, FileText, Layers3, LibraryBig, User } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useSession } from "@/lib/auth-client"
import { PageHeader } from "./-components/page-header"

export const Route = createFileRoute("/dashboard/")({
  component: DashboardPage,
})

const metrics = [
  {
    label: "Drafts in progress",
    value: "0",
    detail: "Start your first research brief from this workspace.",
    icon: FileText,
  },
  {
    label: "Linked sources",
    value: "0",
    detail: "Attach references and source material as you build.",
    icon: LibraryBig,
  },
  {
    label: "Automation state",
    value: "Ready",
    detail: "The dashboard shell is in place and ready for features.",
    icon: Bot,
  },
]

function DashboardPage() {
  const { data: session } = useSession()
  const user = session?.user

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <PageHeader title="Overview" />
      <div className="flex flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        <section className="rounded-3xl border bg-background px-6 py-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-3">
              <Badge variant="outline">Dashboard</Badge>
              <div className="space-y-2">
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  Welcome back{user?.name ? `, ${user.name}` : ""}.
                </h2>
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                  This workspace is set up for research planning, source
                  gathering, and long-form writing. Use it as the control
                  surface for the flows you add next.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border bg-muted/50 px-4 py-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Layers3 className="size-4" />
              </div>
              <div>
                <p className="text-xs font-medium">Layout status</p>
                <p className="text-xs text-muted-foreground">
                  Sidebar, header, and content grid are active.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 xl:grid-cols-3">
          {metrics.map((metric) => (
            <Card key={metric.label}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div className="space-y-1.5">
                  <CardDescription>{metric.label}</CardDescription>
                  <CardTitle className="text-2xl">{metric.value}</CardTitle>
                </div>
                <div className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <metric.icon className="size-4" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{metric.detail}</p>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Research pipeline</CardTitle>
              <CardDescription>
                A simple structure for the work this app is expected to handle.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border bg-muted/30 p-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  01. Brief
                </p>
                <p className="text-sm font-medium">Define the question</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Capture the angle, output format, and constraints for a new
                  piece of work.
                </p>
              </div>

              <div className="rounded-2xl border bg-muted/30 p-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  02. Sources
                </p>
                <p className="text-sm font-medium">Collect evidence</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Attach documents, notes, and references before writing starts.
                </p>
              </div>

              <div className="rounded-2xl border bg-muted/30 p-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  03. Draft
                </p>
                <p className="text-sm font-medium">Generate and refine</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Turn the research set into a first draft and iterate from
                  review feedback.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account snapshot</CardTitle>
              <CardDescription>
                Session details for the active workspace user.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border bg-muted/30 p-4">
                <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {user?.name ?? "No name set"}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {user?.email ?? "Loading session…"}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Clock3 className="size-4 text-muted-foreground" />
                  <p className="text-sm font-medium">Next step</p>
                </div>
                <p className="text-sm leading-6 text-muted-foreground">
                  Connect your first dashboard actions here: new brief creation,
                  source upload, and draft history are natural next additions.
                </p>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  )
}

import { createFileRoute, Link } from "@tanstack/react-router"
import { LibraryBig, PenLine, Search } from "lucide-react"
import { Button } from "@/components/ui/button"

export const Route = createFileRoute("/")({
  component: HomePage,
})

function HomePage() {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link to="/" className="flex items-center gap-2 font-medium">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <LibraryBig className="size-4" />
            </div>
            AI Research Writer
          </Link>
          <Button variant="outline" size="sm" render={<Link to="/login" />}>
            Sign in
          </Button>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-8 text-center">
          <div className="flex flex-col gap-4">
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Write research papers with AI assistance
            </h1>
            <p className="text-muted-foreground text-pretty leading-relaxed">
              Organize sources, draft sections, and refine your writing in one
              place. Sign in to start your next paper.
            </p>
          </div>

          <div className="grid w-full gap-4 sm:grid-cols-3">
            <Feature
              icon={Search}
              title="Research"
              description="Gather and organize references as you write."
            />
            <Feature
              icon={PenLine}
              title="Draft"
              description="Generate and edit sections with AI guidance."
            />
            <Feature
              icon={LibraryBig}
              title="Publish"
              description="Export polished documents ready to submit."
            />
          </div>

          <Button size="lg" render={<Link to="/login" />}>
            Get started
          </Button>
        </div>
      </main>
    </div>
  )
}

function Feature({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-4 text-center">
      <div className="flex size-9 items-center justify-center rounded-md bg-muted">
        <Icon className="size-4 text-muted-foreground" />
      </div>
      <h2 className="text-sm font-medium">{title}</h2>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {description}
      </p>
    </div>
  )
}

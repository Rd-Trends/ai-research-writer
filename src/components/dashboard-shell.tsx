import { Link, useMatches, useRouter } from "@tanstack/react-router"
import {
  BookOpenText,
  Bot,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Search,
  Sparkles,
} from "lucide-react"
import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { signOut, useSession } from "@/lib/auth-client"

type DashboardUser = {
  email: string
  id: string
  name?: string | null
}

type DashboardShellProps = {
  children: ReactNode
  user: DashboardUser
}

type DashboardStaticData = {
  dashboardTitle?: string
  dashboardSubtitle?: string
  contentVariant?: "default" | "flush"
}

const sidebarLinkClassName =
  "flex h-8 items-center gap-2 overflow-hidden rounded-[calc(var(--radius-sm)+2px)] px-2 text-xs text-sidebar-foreground outline-hidden transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>svg]:size-4 [&>svg]:shrink-0"

export function DashboardShell({ children, user }: DashboardShellProps) {
  const router = useRouter()
  const matches = useMatches()
  const { data: session } = useSession()
  const currentUser = session?.user ?? user

  const dashboardStaticData = [...matches]
    .reverse()
    .find((match) => {
      const data = match.staticData as DashboardStaticData | undefined
      return data?.dashboardTitle ?? data?.contentVariant
    })?.staticData as DashboardStaticData | undefined

  const dashboardTitle =
    dashboardStaticData?.dashboardTitle ?? "Dashboard overview"
  const dashboardSubtitle =
    dashboardStaticData?.dashboardSubtitle ?? "Research workspace"
  const isFlushLayout = dashboardStaticData?.contentVariant === "flush"

  async function handleSignOut() {
    await signOut()
    await router.navigate({ to: "/login" })
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon" variant="inset">
        <SidebarHeader className="px-3 py-4">
          <Link
            to="/dashboard"
            className="flex items-center gap-3 rounded-xl border border-sidebar-border/70 bg-sidebar-accent/40 px-3 py-3"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground shadow-sm">
              <Sparkles className="size-4" />
            </div>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-sm font-semibold">
                AI Research Writer
              </p>
              <p className="truncate text-[0.7rem] text-sidebar-foreground/70">
                Research cockpit
              </p>
            </div>
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <Link
                    to="/dashboard"
                    activeOptions={{ exact: true }}
                    activeProps={{
                      className: cn(
                        sidebarLinkClassName,
                        "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                      ),
                    }}
                    className={sidebarLinkClassName}
                  >
                    <LayoutDashboard />
                    <span className="truncate group-data-[collapsible=icon]:hidden">
                      Overview
                    </span>
                  </Link>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <Link
                    to="/dashboard/project"
                    activeProps={{
                      className: cn(
                        sidebarLinkClassName,
                        "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                      ),
                    }}
                    className={sidebarLinkClassName}
                  >
                    <FolderKanban />
                    <span className="truncate group-data-[collapsible=icon]:hidden">
                      Project
                    </span>
                  </Link>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Focus</SidebarGroupLabel>
            <SidebarGroupContent>
              <div className="space-y-3 px-2 py-1 group-data-[collapsible=icon]:hidden">
                <div className="rounded-xl border border-sidebar-border/70 bg-sidebar px-3 py-3">
                  <div className="mb-2 flex items-center gap-2">
                    <BookOpenText className="size-4 text-sidebar-foreground/70" />
                    <p className="text-xs font-medium">Research briefs</p>
                  </div>
                  <p className="text-[0.72rem] leading-5 text-sidebar-foreground/70">
                    Capture questions, attach sources, and turn them into
                    structured writing tasks.
                  </p>
                </div>

                <div className="rounded-xl border border-dashed border-sidebar-border bg-sidebar-accent/30 px-3 py-3">
                  <div className="mb-2 flex items-center gap-2">
                    <Bot className="size-4 text-sidebar-foreground/70" />
                    <p className="text-xs font-medium">Automation status</p>
                  </div>
                  <p className="text-[0.72rem] leading-5 text-sidebar-foreground/70">
                    Dashboard shell is ready. Connect generation flows next.
                  </p>
                </div>
              </div>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="px-3 py-3">
          <div className="rounded-xl border border-sidebar-border/70 bg-sidebar px-3 py-3">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-sidebar-accent-foreground">
                <FileText className="size-4" />
              </div>
              <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                <p className="truncate text-xs font-medium">
                  {currentUser.name ?? "Workspace owner"}
                </p>
                <p className="truncate text-[0.72rem] text-sidebar-foreground/70">
                  {currentUser.email}
                </p>
              </div>
            </div>
          </div>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-h-svh bg-muted/30">
        <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <SidebarTrigger className="shrink-0" />
            <Separator orientation="vertical" className="hidden h-4 sm:block" />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-[0.65rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
                  Research Workspace
                </p>
                <Badge variant="outline" className="hidden sm:inline-flex">
                  Private
                </Badge>
              </div>
              <p className="truncate text-sm font-semibold">{dashboardTitle}</p>
              {!isFlushLayout && (
                <p className="truncate text-xs text-muted-foreground">
                  {dashboardSubtitle}
                </p>
              )}
            </div>

            <div className="relative hidden w-full max-w-xs items-center md:flex">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
              <Input
                aria-label="Search workspace"
                className="pl-8"
                placeholder="Search drafts, sources, notes..."
              />
            </div>

            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </header>

        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            isFlushLayout
              ? "h-[calc(100svh-4rem)] overflow-hidden"
              : "px-4 py-6 sm:px-6"
          )}
        >
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

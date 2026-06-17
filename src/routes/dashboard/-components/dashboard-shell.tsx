import { Link } from "@tanstack/react-router"
import {
  BookOpen,
  FileText,
  FlaskConical,
  FolderOpen,
  HelpCircle,
  LayoutDashboard,
  Search,
  Settings,
  Sparkles,
} from "lucide-react"
import type { ReactNode } from "react"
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
} from "@/components/ui/sidebar"
import { useSession } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

type DashboardUser = {
  email: string
  id: string
  name?: string | null
}

type DashboardShellProps = {
  children: ReactNode
  user: DashboardUser
}

const navLinkClass =
  "flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground [&>svg]:size-4 [&>svg]:shrink-0"

const navLinkActiveClass =
  "bg-sidebar-accent text-sidebar-accent-foreground font-medium"

const workspaceLinks = [
  {
    to: "/dashboard" as const,
    label: "Overview",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    to: "/dashboard/playground" as const,
    label: "Playground",
    icon: FlaskConical,
    exact: false,
  },
  {
    to: "/dashboard/projects" as const,
    label: "Projects",
    icon: FolderOpen,
    exact: false,
  },
]

const researchLinks = [
  {
    to: "/dashboard" as const,
    label: "Research Briefs",
    icon: BookOpen,
    exact: false,
  },
  {
    to: "/dashboard" as const,
    label: "Sources",
    icon: FileText,
    exact: false,
  },
]

const bottomLinks = [
  { to: "/dashboard" as const, label: "Settings", icon: Settings },
  { to: "/dashboard" as const, label: "Get Help", icon: HelpCircle },
  { to: "/dashboard" as const, label: "Search", icon: Search },
]

function UserInitials({
  name,
  email,
}: {
  name?: string | null
  email: string
}) {
  const initials = name
    ? name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : email.slice(0, 2).toUpperCase()
  return (
    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
      {initials}
    </div>
  )
}

export function DashboardShell({ children, user }: DashboardShellProps) {
  const { data: session } = useSession()
  const currentUser = session?.user ?? user

  return (
    <SidebarProvider className="h-svh overflow-hidden">
      <Sidebar collapsible="icon" variant="inset">
        {/* Brand */}
        <SidebarHeader className="px-3 py-4">
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 py-1 group-data-[collapsible=icon]:justify-center"
          >
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <Sparkles className="size-3.5" />
            </div>
            <span className="text-sm font-semibold group-data-[collapsible=icon]:hidden">
              AI Research Writer
            </span>
          </Link>
        </SidebarHeader>

        <SidebarContent className="px-2">
          {/* Workspace nav */}
          <SidebarGroup className="py-1">
            <SidebarGroupContent>
              <SidebarMenu>
                {workspaceLinks.map(({ to, label, icon: Icon, exact }) => (
                  <SidebarMenuItem key={label}>
                    <Link
                      to={to}
                      activeOptions={{ exact }}
                      activeProps={{
                        className: cn(navLinkClass, navLinkActiveClass),
                      }}
                      className={navLinkClass}
                    >
                      <Icon />
                      <span className="truncate group-data-[collapsible=icon]:hidden">
                        {label}
                      </span>
                    </Link>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {/* Research nav */}
          <SidebarGroup className="py-1">
            <SidebarGroupLabel className="group-data-[collapsible=icon]:hidden">
              Research
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {researchLinks.map(({ label, icon: Icon }) => (
                  <SidebarMenuItem key={label}>
                    <span
                      className={cn(navLinkClass, "cursor-default opacity-40")}
                      title="Coming soon"
                    >
                      <Icon />
                      <span className="truncate group-data-[collapsible=icon]:hidden">
                        {label}
                      </span>
                    </span>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        {/* Bottom links + user */}
        <SidebarFooter className="px-2 py-2">
          <SidebarMenu>
            {bottomLinks.map(({ label, icon: Icon }) => (
              <SidebarMenuItem key={label}>
                <span
                  className={cn(navLinkClass, "cursor-default opacity-40")}
                  title="Coming soon"
                >
                  <Icon />
                  <span className="truncate group-data-[collapsible=icon]:hidden">
                    {label}
                  </span>
                </span>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>

          {/* User row */}
          <div className="mt-1 flex items-center gap-2.5 rounded-md px-2 py-2 group-data-[collapsible=icon]:justify-center">
            <UserInitials name={currentUser.name} email={currentUser.email} />
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-xs font-medium text-sidebar-foreground">
                {currentUser.name ?? "Workspace owner"}
              </p>
              <p className="truncate text-[0.7rem] text-sidebar-foreground/60">
                {currentUser.email}
              </p>
            </div>
          </div>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  )
}

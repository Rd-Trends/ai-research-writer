import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { DashboardShell } from "./-components/dashboard-shell"
import { getSession } from "@/lib/auth-session"

export const Route = createFileRoute("/dashboard")({
  beforeLoad: async ({ location }) => {
    const session = await getSession()

    if (!session) {
      throw redirect({
        to: "/login",
        search: { redirect: location.href },
      })
    }

    return { user: session.user }
  },
  component: DashboardLayout,
})

function DashboardLayout() {
  const { user } = Route.useRouteContext()

  return (
    <DashboardShell user={user}>
      <Outlet />
    </DashboardShell>
  )
}

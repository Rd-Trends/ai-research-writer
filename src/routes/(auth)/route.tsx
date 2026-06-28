import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router"
import { LibraryBig } from "lucide-react"
import { getSession } from "@/lib/auth-session"

export const Route = createFileRoute("/(auth)")({
  beforeLoad: async ({ location }) => {
    const session = await getSession()

    if (session) {
      throw redirect({
        to: "/dashboard",
        search: { redirect: location.href },
      })
    }
  },
  component: () => <AuthLayout />,
})

function AuthLayout() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Link
          to="/"
          className="flex items-center gap-2 self-center font-medium"
        >
          <div className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <LibraryBig className="size-4" />
          </div>
          AI Research Writer
        </Link>
        <Outlet />
      </div>
    </div>
  )
}

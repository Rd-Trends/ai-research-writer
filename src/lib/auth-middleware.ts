import { createMiddleware } from "@tanstack/react-start"
import { getRequestHeaders } from "@tanstack/react-start/server"
import { auth } from "@/lib/auth"

/**
 * Server-function middleware that enforces authentication. Server functions are
 * RPC endpoints reachable by direct POST regardless of route guards, so auth
 * MUST be checked inside the handler/middleware — a route `beforeLoad` does not
 * protect them. Downstream handlers read `context.user`.
 */
export const authedMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const headers = getRequestHeaders()
    const session = await auth.api.getSession({ headers })

    if (!session) {
      throw new Error("Unauthorized")
    }

    return next({ context: { user: session.user } })
  }
)

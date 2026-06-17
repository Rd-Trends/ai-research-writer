import { queryOptions } from "@tanstack/react-query"
import { getProject, listProjects } from "@/server/projects"
import { listResources } from "@/server/resources"

/**
 * Centralised query keys + options. Server functions are the fetchers; React
 * Query owns client caching, background refetch, and invalidation. Routes
 * prefetch via `queryClient.ensureQueryData(...)` in their loader and read the
 * same options with `useSuspenseQuery(...)` in the component, so SSR and client
 * navigation share one cache entry.
 */

export const projectKeys = {
  all: ["projects"] as const,
  list: () => [...projectKeys.all, "list"] as const,
  detail: (id: string) => [...projectKeys.all, "detail", id] as const,
}

export const resourceKeys = {
  all: ["resources"] as const,
  list: (projectId: string) =>
    [...resourceKeys.all, "list", projectId] as const,
}

export const projectsQueryOptions = () =>
  queryOptions({
    queryKey: projectKeys.list(),
    queryFn: () => listProjects(),
  })

export const projectQueryOptions = (id: string) =>
  queryOptions({
    queryKey: projectKeys.detail(id),
    queryFn: () => getProject({ data: { id } }),
  })

export const resourcesQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: resourceKeys.list(projectId),
    queryFn: () => listResources({ data: { projectId } }),
  })

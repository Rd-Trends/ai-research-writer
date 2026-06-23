import { queryOptions } from "@tanstack/react-query"
import type { ChatUIMessage } from "@/lib/chat-types"
import { listMessages } from "@/server/messages"
import { getProject, listProjects } from "@/server/projects"
import {
  listReferences,
  type ReferenceRow,
  renderBibliography,
} from "@/server/references"
import { listResources } from "@/server/resources"
import { getSection, listSections, type SectionDetail } from "@/server/sections"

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

export const messageKeys = {
  all: ["messages"] as const,
  list: (projectId: string) => [...messageKeys.all, "list", projectId] as const,
}

export const sectionKeys = {
  all: ["sections"] as const,
  list: (projectId: string) => [...sectionKeys.all, "list", projectId] as const,
  detail: (id: string) => [...sectionKeys.all, "detail", id] as const,
}

export const referenceKeys = {
  all: ["references"] as const,
  list: (projectId: string) =>
    [...referenceKeys.all, "list", projectId] as const,
  bibliography: (projectId: string) =>
    [...referenceKeys.all, "bibliography", projectId] as const,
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

export const messagesQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: messageKeys.list(projectId),
    queryFn: () =>
      listMessages({ data: { projectId } }) as Promise<ChatUIMessage[]>,
  })

export const sectionsQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: sectionKeys.list(projectId),
    queryFn: () => listSections({ data: { projectId } }),
  })

export const sectionQueryOptions = (id: string) =>
  queryOptions({
    queryKey: sectionKeys.detail(id),
    // Re-assert the real content type the RPC boundary widened to JsonValue.
    queryFn: () => getSection({ data: { id } }) as Promise<SectionDetail>,
  })

export const referencesQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: referenceKeys.list(projectId),
    // Re-assert CSL-JSON the RPC boundary widened to JsonValue.
    queryFn: () =>
      listReferences({ data: { projectId } }) as Promise<ReferenceRow[]>,
  })

export const bibliographyQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: referenceKeys.bibliography(projectId),
    queryFn: () => renderBibliography({ data: { projectId } }),
  })

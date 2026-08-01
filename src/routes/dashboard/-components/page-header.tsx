import type { ReactNode } from "react"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

type PageHeaderProps = {
  title: string
  /** Optional node rendered before the title (e.g. a back button) */
  leading?: ReactNode
  /** Optional node rendered inline after the title (e.g. status badges) */
  meta?: ReactNode
  /** Optional content rendered on the right side of the header */
  actions?: ReactNode
}

/**
 * Thin sticky top bar for dashboard pages.
 * Import and render this as the first element inside each page component.
 */
export function PageHeader({ title, leading, meta, actions }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4">
      <SidebarTrigger className="size-7 shrink-0" />
      <Separator orientation="vertical" className="h-4" />
      {leading}
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {title}
      </span>
      {/* Badges are supplementary (also shown in the status bar) — hide them on
          small screens so the fixed-height header never wraps and clips. */}
      {meta && (
        <div className="hidden shrink-0 items-center gap-2 sm:flex">{meta}</div>
      )}
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </header>
  )
}

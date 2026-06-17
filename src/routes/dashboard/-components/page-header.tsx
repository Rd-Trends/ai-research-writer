import type { ReactNode } from "react"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

type PageHeaderProps = {
  title: string
  /** Optional content rendered on the right side of the header */
  actions?: ReactNode
}

/**
 * Thin sticky top bar for dashboard pages.
 * Import and render this as the first element inside each page component.
 */
export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4">
      <SidebarTrigger className="size-7 shrink-0" />
      <Separator orientation="vertical" className="h-4" />
      <span className="text-sm font-medium">{title}</span>
      {actions && (
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      )}
    </header>
  )
}

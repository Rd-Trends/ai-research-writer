import { Toolbar as ToolbarPrimitive } from "@base-ui/react/toolbar"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"

// ---------------------------------------------------------------------------
// Toolbar root
// ---------------------------------------------------------------------------

const Toolbar = ({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Root>) => (
  <ToolbarPrimitive.Root
    className={cn("flex items-center gap-1", className)}
    {...props}
  />
)

// ---------------------------------------------------------------------------
// Toggle-item variant styles (consumed by EditorButton via buttonVariants)
// ---------------------------------------------------------------------------

const toggleVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:bg-muted hover:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border border-input bg-transparent shadow-xs hover:bg-accent hover:text-accent-foreground",
      },
      size: {
        default: "h-9 min-w-9 px-2",
        sm: "h-8 min-w-8 px-1.5",
        lg: "h-10 min-w-10 px-2.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

// ---------------------------------------------------------------------------
// ToolbarGroup – visual grouping of toolbar items.
//
// The `type` prop ("single" | "multiple") is accepted for backward compat but
// intentionally ignored: toggle state is managed by the Tiptap editor, not by
// a component-level selection model.
// ---------------------------------------------------------------------------

const ToolbarToggleGroup = ({
  className,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  type: _type,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Group> & {
  type?: "single" | "multiple"
}) => (
  <ToolbarPrimitive.Group
    data-slot="toggle-group"
    className={cn("flex w-fit items-center gap-0.5 rounded-md", className)}
    {...props}
  />
)

// ---------------------------------------------------------------------------
// ToolbarSeparator
// ---------------------------------------------------------------------------

const ToolbarSeparator = ({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Separator>) => (
  <ToolbarPrimitive.Separator
    className={cn("mx-1 h-4 w-px bg-border", className)}
    {...props}
  />
)

// ---------------------------------------------------------------------------
// ToolbarButton – plain action button inside the toolbar.
//
// Accepts the base-ui `render` prop so it can be composed with other base-ui
// triggers (Menu.Trigger, Popover.Trigger, Tooltip.Trigger, etc.) without
// needing Radix-style `asChild`.
//
// Example – menu trigger inside a toolbar:
//   <DropdownMenu>
//     <ToolbarButton render={<DropdownMenuTrigger />}>…</ToolbarButton>
//   </DropdownMenu>
// ---------------------------------------------------------------------------

const ToolbarButton = ({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Button>) => (
  <ToolbarPrimitive.Button
    className={cn(
      "inline-flex h-8 items-center justify-center rounded-md bg-transparent px-2 text-sm font-medium transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
      className
    )}
    {...props}
  />
)

// ---------------------------------------------------------------------------
// ToolbarLink – semantic link element inside a toolbar
// ---------------------------------------------------------------------------

const ToolbarLink = ToolbarPrimitive.Link

export {
  Toolbar,
  ToolbarButton,
  ToolbarLink,
  ToolbarSeparator,
  ToolbarToggleGroup,
  toggleVariants,
}

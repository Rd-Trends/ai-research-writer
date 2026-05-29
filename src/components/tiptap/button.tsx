"use client"

import { Fragment, useMemo } from "react"

import { buttonVariants } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { parseShortcutKeys } from "@/lib/tiptap-utils"
import { cn } from "@/lib/utils"

import { ToolbarButton } from "./toolbar"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// Override `onClick` with the standard React type so button components
// (MarkButton, BlockquoteButton, etc.) can call onClick(event) with a plain
// React.MouseEvent without needing to import base-ui's BaseUIEvent.
export type EditorButtonProps = Omit<
  React.ComponentProps<typeof ToolbarButton>,
  "onClick"
> & {
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  isActive?: boolean
  showTooltip?: boolean
  tooltip?: React.ReactNode
  shortcutKeys?: string
  /** Visual variant forwarded to buttonVariants */
  variant?:
    | "default"
    | "ghost"
    | "secondary"
    | "outline"
    | "destructive"
    | "link"
  /** Size token forwarded to buttonVariants */
  size?:
    | "default"
    | "xs"
    | "sm"
    | "lg"
    | "icon"
    | "icon-xs"
    | "icon-sm"
    | "icon-lg"
}

// ---------------------------------------------------------------------------
// ShortcutDisplay
// ---------------------------------------------------------------------------

export const ShortcutDisplay: React.FC<{ shortcuts: string[] }> = ({
  shortcuts,
}) => {
  if (shortcuts.length === 0) return null

  return (
    <KbdGroup>
      {shortcuts.map((key, index) => (
        <Fragment key={key}>
          {index > 0 && (
            <span className="text-[0.625rem] text-muted-foreground/50">+</span>
          )}
          <Kbd>{key}</Kbd>
        </Fragment>
      ))}
    </KbdGroup>
  )
}

// ---------------------------------------------------------------------------
// EditorButton
//
// A toolbar-aware button with optional tooltip.
//
// Tooltip composition follows the base-ui pattern:
//   <Tooltip.Trigger render={<Toolbar.Button />} />
//
// The `render` prop (from ToolbarButton / base-ui) is forwarded transparently,
// enabling composition with popup triggers without `asChild`:
//   <EditorButton render={<DropdownMenuTrigger />} tooltip="Heading">…</EditorButton>
// ---------------------------------------------------------------------------

export const EditorButton = ({
  className,
  children,
  tooltip,
  showTooltip = true,
  shortcutKeys,
  isActive,
  variant,
  size,
  ...props
}: EditorButtonProps) => {
  const shortcuts = useMemo<string[]>(
    () => parseShortcutKeys({ shortcutKeys }),
    [shortcutKeys]
  )

  const buttonClassName = cn(
    buttonVariants({
      variant: variant ?? (isActive ? "secondary" : "ghost"),
      size: size ?? "icon-sm",
    }),
    className
  )

  if (!tooltip || !showTooltip) {
    return (
      <ToolbarButton className={buttonClassName} {...props}>
        {children}
      </ToolbarButton>
    )
  }

  return (
    <TooltipProvider delay={200}>
      <Tooltip>
        {/*
         * base-ui pattern: Tooltip.Trigger render={<Toolbar.Button />}
         * Children of TooltipTrigger become children of the rendered button.
         * Additional base-ui triggers (e.g. render={<DropdownMenuTrigger />})
         * compose correctly through the ToolbarButton render prop.
         */}
        <TooltipTrigger
          render={<ToolbarButton className={buttonClassName} {...props} />}
        >
          {children}
        </TooltipTrigger>
        <TooltipContent>
          <div className="flex flex-col gap-1">
            {tooltip}
            {shortcuts.length > 0 && <ShortcutDisplay shortcuts={shortcuts} />}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export default EditorButton

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react"
import { useState } from "react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { sectionKeys } from "@/lib/queries"
import { cn } from "@/lib/utils"
import type { OutlineNode } from "@/server/sections"
import { createSection, deleteSection, moveSection } from "@/server/sections"
import { useEditorBridge } from "./editor-bridge"

/**
 * The section tree (PRD §5.3) for structured / research projects: select,
 * add (incl. nested subsections), reorder within a sibling group, and delete.
 * Free-form projects have a single section and don't render this.
 */
export function SectionTree({
  projectId,
  sections,
}: {
  projectId: string
  sections: OutlineNode[]
}) {
  const queryClient = useQueryClient()
  const { activeSectionId, setActiveSectionId } = useEditorBridge()
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: sectionKeys.list(projectId) })

  const add = useMutation({
    mutationFn: (vars: { parentId: string | null }) =>
      createSection({ data: { projectId, parentId: vars.parentId } }),
    onSuccess: (section) => {
      setActiveSectionId(section.id)
      invalidate()
    },
  })

  const move = useMutation({
    mutationFn: (vars: { id: string; direction: "up" | "down" }) =>
      moveSection({ data: vars }),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: (id: string) => deleteSection({ data: { id } }),
    onSuccess: (_res, id) => {
      if (activeSectionId === id) {
        const next = sections.find((s) => s.id !== id)
        setActiveSectionId(next?.id ?? null)
      }
      invalidate()
    },
  })

  const deleteTarget = sections.find((s) => s.id === deleteTargetId)

  // Group by parent and order so we can render the tree from the flat list.
  const byParent = new Map<string | null, OutlineNode[]>()
  for (const s of sections) {
    const list = byParent.get(s.parentId) ?? []
    list.push(s)
    byParent.set(s.parentId, list)
  }
  for (const list of byParent.values()) list.sort((a, b) => a.order - b.order)

  const renderNodes = (parentId: string | null, depth: number) => {
    const nodes = byParent.get(parentId) ?? []
    return nodes.map((node, i) => (
      <div key={node.id}>
        <Row
          node={node}
          depth={depth}
          active={node.id === activeSectionId}
          canMoveUp={i > 0}
          canMoveDown={i < nodes.length - 1}
          onSelect={() => setActiveSectionId(node.id)}
          onAddChild={() => add.mutate({ parentId: node.id })}
          onMoveUp={() => move.mutate({ id: node.id, direction: "up" })}
          onMoveDown={() => move.mutate({ id: node.id, direction: "down" })}
          onDeleteRequest={() => setDeleteTargetId(node.id)}
        />
        {renderNodes(node.id, depth + 1)}
      </div>
    ))
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-9 shrink-0 items-center justify-between border-b px-3">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Sections
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label="Add section"
          title="Add section"
          onClick={() => add.mutate({ parentId: null })}
        >
          <Plus className="size-4" />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {sections.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            No sections yet. Add one to start.
          </p>
        ) : (
          renderNodes(null, 0)
        )}
      </div>

      <ConfirmDialog
        open={deleteTargetId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetId(null)
        }}
        title="Delete section?"
        description={`"${deleteTarget?.title || "Untitled section"}" and any subsections will be permanently deleted.`}
        pending={remove.isPending}
        pendingLabel="Deleting…"
        onConfirm={() => {
          if (deleteTargetId) remove.mutate(deleteTargetId)
        }}
      />
    </div>
  )
}

function Row({
  node,
  depth,
  active,
  canMoveUp,
  canMoveDown,
  onSelect,
  onAddChild,
  onMoveUp,
  onMoveDown,
  onDeleteRequest,
}: {
  node: OutlineNode
  depth: number
  active: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onSelect: () => void
  onAddChild: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDeleteRequest: () => void
}) {
  return (
    <div
      className={cn(
        "group flex items-center gap-1 rounded-md pr-1 hover:bg-accent/60",
        active && "bg-accent"
      )}
      style={{ paddingLeft: `${depth * 12 + 4}px` }}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex-1 truncate py-1.5 text-left text-sm"
      >
        {node.title || "Untitled section"}
      </button>
      {/* Reveal on hover for desktop, but keep visible on touch (no hover) so
          sections stay editable on a phone/tablet. */}
      <div className="flex items-center opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        <RowAction label="Add subsection" onClick={onAddChild}>
          <Plus className="size-3.5" />
        </RowAction>
        <RowAction label="Move up" onClick={onMoveUp} disabled={!canMoveUp}>
          <ChevronUp className="size-3.5" />
        </RowAction>
        <RowAction
          label="Move down"
          onClick={onMoveDown}
          disabled={!canMoveDown}
        >
          <ChevronDown className="size-3.5" />
        </RowAction>
        <RowAction label="Delete section" onClick={onDeleteRequest}>
          <Trash2 className="size-3.5 text-destructive" />
        </RowAction>
      </div>
    </div>
  )
}

function RowAction({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick?: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-7 shrink-0"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

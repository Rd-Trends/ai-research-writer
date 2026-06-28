import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { BookMarked, Plus, Quote, Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  CSL_ITEM_TYPE_LABELS,
  CSL_ITEM_TYPES,
  type CslItemType,
  type CslJson,
  parseAuthors,
  REFERENCE_FORMAT_LABELS,
  yearToCslDate,
} from "@/lib/csl"
import {
  bibliographyQueryOptions,
  referenceKeys,
  resourcesQueryOptions,
} from "@/lib/queries"
import { addReference, deleteReference } from "@/server/references"
import { insertCitationIntoEditor, useEditorBridge } from "./editor-bridge"

/**
 * References manager (PRD §5.4) for research projects. Add a reference from a
 * ready source's metadata or by hand; references are stored as CSL-JSON and the
 * list below is the live citeproc-rendered bibliography in the project's style.
 * Each entry can be cited into the open section at the cursor.
 */
export function ReferencesPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const { editorRef, activeSectionId } = useEditorBridge()
  const [adding, setAdding] = useState(false)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)

  const { data: bib } = useSuspenseQuery(bibliographyQueryOptions(projectId))
  const { data: resources } = useSuspenseQuery(resourcesQueryOptions(projectId))

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: referenceKeys.all })

  const refById = new Map(bib.references.map((r) => [r.id, r]))

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteReference({ data: { id } }),
    onSuccess: () => {
      invalidate()
      toast.success("Reference removed.")
    },
    onError: () => toast.error("Could not remove reference."),
  })

  const handleInsert = (referenceId: string) => {
    const ref = refById.get(referenceId)
    if (!ref) return
    if (!activeSectionId) {
      toast.error("Open a section to insert a citation.")
      return
    }
    const ok = insertCitationIntoEditor(editorRef.current, {
      referenceId: ref.id,
      citationKey: ref.citationKey,
      label: ref.label,
    })
    if (ok) toast.success("Citation inserted.")
    else toast.error("Couldn't insert — click into the document first.")
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">References</h3>
          <p className="text-xs text-muted-foreground">
            Stored as CSL-JSON, formatted by citeproc.
          </p>
        </div>
        <Badge variant="outline">{REFERENCE_FORMAT_LABELS[bib.format]}</Badge>
      </div>

      <AddFromSource
        projectId={projectId}
        resources={resources}
        onAdded={invalidate}
      />

      {adding ? (
        <ManualReferenceForm
          projectId={projectId}
          onDone={() => {
            setAdding(false)
            invalidate()
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" /> Add reference manually
        </Button>
      )}

      <div className="flex flex-col gap-2">
        {bib.bibliography.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No references yet. Add one from a source above, or ask the assistant
            to cite a source while drafting.
          </p>
        ) : (
          bib.bibliography.map((entry) => {
            const ref = refById.get(entry.id)
            return (
              <div
                key={entry.id}
                className="flex flex-col gap-1.5 rounded-lg border p-3"
              >
                <div className="flex items-start gap-2">
                  <BookMarked className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <BibEntryHtml html={entry.html} />
                    {ref && bib.inText[entry.id] && (
                      <span className="inline-block rounded bg-primary/10 px-1 text-[0.7rem] font-medium text-primary">
                        {bib.inText[entry.id]}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      title="Insert citation at cursor"
                      aria-label="Insert citation"
                      onClick={() => handleInsert(entry.id)}
                    >
                      <Quote className="size-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      title="Remove reference"
                      aria-label="Remove reference"
                      onClick={() => setDeleteTargetId(entry.id)}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      <ConfirmDialog
        open={deleteTargetId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetId(null)
        }}
        title="Remove reference?"
        description="This reference and any in-text citations pointing to it will be removed."
        confirmLabel="Remove"
        pendingLabel="Removing…"
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTargetId) deleteMutation.mutate(deleteTargetId)
        }}
      />
    </div>
  )
}

function BibEntryHtml({ html }: { html: string }) {
  return (
    <p
      className="text-sm leading-snug [&_i]:italic"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: citeproc emits trusted formatting (<i>, <b>, links), not user HTML
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function AddFromSource({
  projectId,
  resources,
  onAdded,
}: {
  projectId: string
  resources: { id: string; title: string; status: string }[]
  onAdded: () => void
}) {
  const [resourceId, setResourceId] = useState<string>("")
  const ready = resources.filter((r) => r.status === "ready")

  const mutation = useMutation({
    mutationFn: (id: string) =>
      addReference({ data: { projectId, resourceId: id } }),
    onSuccess: () => {
      setResourceId("")
      onAdded()
      toast.success("Reference added from source.")
    },
    onError: (err) =>
      toast.error(
        err instanceof Error ? err.message : "Could not add reference."
      ),
  })

  if (ready.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
        Add and process a source to create references from it.
      </p>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <Select value={resourceId} onValueChange={(v) => setResourceId(v ?? "")}>
        <SelectTrigger className="flex-1">
          <SelectValue placeholder="Add from a source…" />
        </SelectTrigger>
        <SelectContent>
          {ready.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        size="sm"
        disabled={!resourceId || mutation.isPending}
        onClick={() => resourceId && mutation.mutate(resourceId)}
      >
        Add
      </Button>
    </div>
  )
}

function ManualReferenceForm({
  projectId,
  onDone,
  onCancel,
}: {
  projectId: string
  onDone: () => void
  onCancel: () => void
}) {
  const [type, setType] = useState<CslItemType>("article-journal")
  const [title, setTitle] = useState("")
  const [authors, setAuthors] = useState("")
  const [year, setYear] = useState("")
  const [container, setContainer] = useState("")

  const mutation = useMutation({
    mutationFn: () => {
      const csl: Partial<CslJson> = { type, title: title.trim() }
      const parsed = parseAuthors(authors)
      if (parsed.length) csl.author = parsed
      const issued = yearToCslDate(year.trim())
      if (issued) csl.issued = issued
      if (container.trim()) csl["container-title"] = container.trim()
      return addReference({ data: { projectId, csl } })
    },
    onSuccess: () => {
      toast.success("Reference added.")
      onDone()
    },
    onError: (err) =>
      toast.error(
        err instanceof Error ? err.message : "Could not add reference."
      ),
  })

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
      <Select
        value={type}
        onValueChange={(v) => v && setType(v as CslItemType)}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {CSL_ITEM_TYPES.map((t) => (
            <SelectItem key={t} value={t}>
              {CSL_ITEM_TYPE_LABELS[t]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
      />
      <Input
        value={authors}
        onChange={(e) => setAuthors(e.target.value)}
        placeholder="Authors (e.g. Smith, J. and Doe, A.)"
      />
      <div className="flex gap-2">
        <Input
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder="Year"
          className="w-24"
        />
        <Input
          value={container}
          onChange={(e) => setContainer(e.target.value)}
          placeholder="Journal / publisher"
          className="flex-1"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!title.trim() || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          Add reference
        </Button>
      </div>
    </div>
  )
}

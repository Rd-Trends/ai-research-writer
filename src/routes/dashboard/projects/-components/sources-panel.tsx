import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Globe,
  Link2,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
} from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ResourceStatus } from "@/db/schema/app"
import { resourceKeys, resourcesQueryOptions } from "@/lib/queries"
import { cn } from "@/lib/utils"
import {
  addUrlResource,
  deleteResource,
  reingestResource,
  uploadResource,
} from "@/server/resources"

const STATUS_META: Record<
  ResourceStatus,
  { label: string; icon: typeof Loader2; className: string; spin?: boolean }
> = {
  pending: {
    label: "Queued",
    icon: Loader2,
    className: "text-muted-foreground",
    spin: true,
  },
  processing: {
    label: "Processing",
    icon: Loader2,
    className: "text-blue-600 dark:text-blue-400",
    spin: true,
  },
  ready: {
    label: "Ready",
    icon: CheckCircle2,
    className: "text-emerald-600 dark:text-emerald-400",
  },
  failed: {
    label: "Failed",
    icon: AlertCircle,
    className: "text-destructive",
  },
}

const TYPE_ICON = {
  pdf: FileText,
  docx: FileText,
  url: Globe,
} as const

export function SourcesPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const [url, setUrl] = useState("")
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const { data: resources } = useSuspenseQuery({
    ...resourcesQueryOptions(projectId),
    // Poll while anything is still being ingested so status badges stay live.
    refetchInterval: (query) =>
      query.state.data?.some(
        (r) => r.status === "pending" || r.status === "processing"
      )
        ? 2500
        : false,
  })

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: resourceKeys.list(projectId) })

  const uploadMutation = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        const fd = new FormData()
        fd.append("projectId", projectId)
        fd.append("file", file)
        await uploadResource({ data: fd })
      }
      return files.length
    },
    onSuccess: (count) => {
      invalidate()
      toast.success(count > 1 ? "Files uploaded." : "File uploaded.")
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Upload failed."),
    onSettled: () => {
      if (fileInput.current) fileInput.current.value = ""
    },
  })

  const addUrlMutation = useMutation({
    mutationFn: (value: string) =>
      addUrlResource({ data: { projectId, url: value } }),
    onSuccess: () => {
      setUrl("")
      invalidate()
      toast.success("URL added.")
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Could not add URL."),
  })

  const reingestMutation = useMutation({
    mutationFn: (id: string) => reingestResource({ data: { id } }),
    onSuccess: invalidate,
    onError: () => toast.error("Could not re-process source."),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteResource({ data: { id } }),
    onSuccess: () => {
      invalidate()
      toast.success("Source removed.")
    },
    onError: () => toast.error("Could not remove source."),
  })

  const busy = uploadMutation.isPending || addUrlMutation.isPending

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    uploadMutation.mutate(Array.from(files))
  }

  const handleAddUrl = () => {
    if (!url.trim()) return
    addUrlMutation.mutate(url.trim())
  }

  const deleteTarget = resources.find((r) => r.id === deleteTargetId)

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto bg-card p-4">
      <div>
        <h3 className="text-sm font-semibold">Sources</h3>
        <p className="text-xs text-muted-foreground">
          PDF, DOCX, or a web page. Each is parsed, chunked, and embedded.
        </p>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        multiple
        hidden
        onChange={(e) => handleFiles(e.target.files)}
      />

      <Button
        variant="outline"
        className="w-full justify-start"
        disabled={busy}
        onClick={() => fileInput.current?.click()}
      >
        <Upload className="size-4" />
        Upload PDF or DOCX
      </Button>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Link2 className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddUrl()
            }}
            placeholder="Paste a URL"
            className="pl-8"
            disabled={busy}
          />
        </div>
        <Button onClick={handleAddUrl} disabled={busy || !url.trim()}>
          Add
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {resources.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No sources yet.
          </p>
        ) : (
          resources.map((resource) => {
            const status = STATUS_META[resource.status]
            const StatusIcon = status.icon
            const TypeIcon = TYPE_ICON[resource.type]
            return (
              <div
                key={resource.id}
                className="flex flex-col gap-1.5 rounded-lg border p-3"
              >
                <div className="flex items-start gap-2.5">
                  <TypeIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-sm font-medium"
                      title={resource.title}
                    >
                      {resource.title}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <StatusIcon
                        className={cn(
                          "size-3",
                          status.className,
                          status.spin && "animate-spin"
                        )}
                      />
                      <span className={cn("text-xs", status.className)}>
                        {status.label}
                      </span>
                      {resource.type === "url" && (
                        <Badge variant="outline" className="ml-auto">
                          web
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    {resource.status === "failed" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        onClick={() => reingestMutation.mutate(resource.id)}
                        aria-label="Retry"
                      >
                        <RotateCw className="size-3" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      aria-label="Remove source"
                      onClick={() => setDeleteTargetId(resource.id)}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
                {resource.status === "failed" && resource.error && (
                  <p className="pl-6 text-xs text-destructive">
                    {resource.error}
                  </p>
                )}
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
        title="Remove source?"
        description={`"${deleteTarget?.title}" will be removed from this project, along with any chunks indexed from it.`}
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

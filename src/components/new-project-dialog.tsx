import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ProjectType, ReferenceFormat } from "@/db/schema/app"
import { projectKeys } from "@/lib/queries"
import { cn } from "@/lib/utils"
import { createProject } from "@/server/projects"

const TYPES: {
  value: ProjectType
  label: string
  description: string
}[] = [
  {
    value: "freeform",
    label: "Free-form",
    description: "A single document. Sources assist but don't constrain.",
  },
  {
    value: "structured",
    label: "Structured",
    description: "Chapters and sections, like a thesis or project report.",
  },
  {
    value: "research",
    label: "Research",
    description: "Structured + citation style. Strictly grounded in sources.",
  },
]

const REFERENCE_FORMATS: Record<ReferenceFormat, string> = {
  apa: "APA",
  mla: "MLA",
  chicago: "Chicago",
  ieee: "IEEE",
  harvard: "Harvard",
  vancouver: "Vancouver",
}

export function NewProjectDialog({
  trigger,
}: {
  trigger: (open: () => void) => React.ReactNode
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [type, setType] = useState<ProjectType>("structured")
  const [referenceFormat, setReferenceFormat] = useState<ReferenceFormat>("apa")

  const reset = () => {
    setTitle("")
    setType("structured")
    setReferenceFormat("apa")
  }

  const createMutation = useMutation({
    mutationFn: () =>
      createProject({
        data: {
          title: title.trim(),
          type,
          referenceFormat: type === "research" ? referenceFormat : undefined,
        },
      }),
    onSuccess: async (project) => {
      queryClient.invalidateQueries({ queryKey: projectKeys.list() })
      toast.success("Project created.")
      setOpen(false)
      reset()
      await router.navigate({
        to: "/dashboard/projects/$projectId",
        params: { projectId: project.id },
      })
    },
    onError: (err) =>
      toast.error(
        err instanceof Error ? err.message : "Could not create project."
      ),
  })

  const submitting = createMutation.isPending

  const handleCreate = () => {
    if (!title.trim()) {
      toast.error("Give your project a title.")
      return
    }
    createMutation.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger(() => setOpen(true))}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Pick a shape. It decides how the assistant grounds its answers and
            how the work exports.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-2">
          <Field>
            <FieldLabel htmlFor="project-title">Title</FieldLabel>
            <Input
              id="project-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Literature review on transformer models"
              disabled={submitting}
            />
          </Field>

          <Field>
            <FieldLabel>Type</FieldLabel>
            <div className="grid gap-2">
              {TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setType(t.value)}
                  disabled={submitting}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left transition-colors",
                    type === t.value
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "hover:bg-muted/50"
                  )}
                >
                  <p className="text-sm font-medium">{t.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.description}
                  </p>
                </button>
              ))}
            </div>
          </Field>

          {type === "research" && (
            <Field>
              <FieldLabel htmlFor="reference-format">
                Reference format
              </FieldLabel>
              <Select
                items={REFERENCE_FORMATS}
                value={referenceFormat}
                onValueChange={(v) => setReferenceFormat(v as ReferenceFormat)}
              >
                <SelectTrigger id="reference-format" className="w-full">
                  <SelectValue placeholder="Choose a citation style" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(REFERENCE_FORMATS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                Citations and the bibliography render in this style at export.
              </FieldDescription>
            </Field>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={submitting}>
            {submitting ? "Creating…" : "Create project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

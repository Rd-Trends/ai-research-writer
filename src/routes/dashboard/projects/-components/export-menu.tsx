import { Download, FileText, FileType, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ProjectType } from "@/db/schema/app"

/**
 * Export entry point (PRD §5.5). Offers DOCX / PDF / Markdown for the current
 * project; research projects render their bibliography + in-text citations in
 * the project's style server-side. DOCX/Markdown download via an attachment
 * response; PDF opens a print-ready page and triggers the browser's "Save as
 * PDF" (no headless-browser dependency).
 */
export function ExportMenu({
  projectId,
  projectType,
}: {
  projectId: string
  projectType: ProjectType
}) {
  const base = `/api/export/${projectId}`

  const downloadFile = (format: "docx" | "md") => {
    triggerDownload(`${base}?format=${format}`, false)
  }
  const openPdf = () => {
    triggerDownload(`${base}?format=pdf`, true)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm">
            <Download className="size-4" />
            Export
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Export document</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => downloadFile("docx")}>
            <FileText className="size-4" />
            Word (.docx)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openPdf}>
            <FileType className="size-4" />
            PDF (print)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => downloadFile("md")}>
            <Globe className="size-4" />
            Markdown (.md)
          </DropdownMenuItem>
          {projectType === "research" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Includes formatted citations + bibliography.
              </DropdownMenuLabel>
            </>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Fetch the export URL through a transient anchor so attachment responses
 * download without navigating the SPA away. PDF opens in a new tab so its
 * print dialog can run.
 */
function triggerDownload(url: string, newTab: boolean): void {
  const a = document.createElement("a")
  a.href = url
  a.rel = "noopener"
  if (newTab) a.target = "_blank"
  document.body.appendChild(a)
  a.click()
  a.remove()
}

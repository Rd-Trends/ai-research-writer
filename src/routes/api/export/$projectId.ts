import { createFileRoute } from "@tanstack/react-router"
import { auth } from "@/lib/auth"
import { buildExportDoc, exportFilename } from "@/server/export/document"
import { toDocx } from "@/server/export/docx"
import { toHtml } from "@/server/export/html"
import { toMarkdown } from "@/server/export/markdown"

/**
 * Format-aware export (PRD §5.5). `GET /api/export/<projectId>?format=docx|pdf|md`
 * builds the project's export model (sections + citeproc-resolved citations and
 * bibliography for research) and streams the chosen format back as a download.
 *
 * A raw route handler, so it checks the session explicitly and scopes the build
 * to the caller (AGENTS hard rule #2) — `buildExportDoc` re-verifies ownership.
 *
 * Generation is synchronous: a single document's docx/markdown/html render in
 * well under a second, so it doesn't need the ingestion worker's job queue —
 * the user gets an immediate download instead of a poll-for-status round trip.
 */

const EXPORT_FORMATS = ["docx", "md", "pdf", "html"] as const
type ExportFormat = (typeof EXPORT_FORMATS)[number]

export const Route = createFileRoute("/api/export/$projectId")({
  server: {
    handlers: {
      GET: async ({
        request,
        params,
      }: {
        request: Request
        params: { projectId: string }
      }) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session) return new Response("Unauthorized", { status: 401 })

        const url = new URL(request.url)
        const raw = url.searchParams.get("format") ?? "docx"
        const format = (
          EXPORT_FORMATS.includes(raw as ExportFormat) ? raw : "docx"
        ) as ExportFormat

        let doc: Awaited<ReturnType<typeof buildExportDoc>>
        try {
          doc = await buildExportDoc(params.projectId, session.user.id)
        } catch (err) {
          const message = err instanceof Error ? err.message : "Export failed"
          const status = message === "Project not found" ? 404 : 500
          return new Response(message, { status })
        }

        switch (format) {
          case "md":
            return download(
              toMarkdown(doc),
              "text/markdown; charset=utf-8",
              exportFilename(doc, "md")
            )
          case "pdf":
          case "html":
            // The PDF path: a print-ready HTML page (auto-opens the print
            // dialog for `pdf`) the browser turns into a PDF via "Save as PDF".
            return new Response(toHtml(doc, { autoPrint: format === "pdf" }), {
              headers: { "content-type": "text/html; charset=utf-8" },
            })
          default: {
            const buffer = await toDocx(doc)
            // Buffer is a Uint8Array; cast to BodyInit (the DOM lib types don't
            // accept the `ArrayBufferLike`-generic Uint8Array directly).
            return download(
              new Uint8Array(buffer) as unknown as BodyInit,
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              exportFilename(doc, "docx")
            )
          }
        }
      },
    },
  },
})

/** A file download response with the right disposition + content type. */
function download(
  body: BodyInit,
  contentType: string,
  filename: string
): Response {
  return new Response(body, {
    headers: {
      "content-type": contentType,
      "content-disposition": `attachment; filename="${filename}"`,
    },
  })
}

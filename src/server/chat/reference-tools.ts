import { tool, type UIMessageStreamWriter } from "ai"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { resources } from "@/db/schema/app"
import type { ChatUIMessage, InsertCitationOutput } from "@/lib/chat-types"
import { createReference, getProjectReferences } from "@/server/references-repo"

/**
 * Reference tools (PRD §5.4, §7) connecting the assistant to bibliographic
 * management for research projects. `addReference` turns a source into a
 * CSL-JSON reference; `insertCitation` binds an in-text marker to one. Like
 * `editDocument`, `insertCitation` is *applied client-side* — its execute
 * resolves the reference, streams it as a transient `data-applyCitation` part
 * for the client to insert into the live editor (so we don't manipulate
 * ProseMirror on the server), and echoes it back for the agent loop / chat UI.
 */
export function createReferenceTools(opts: {
  projectId: string
  activeSectionId: string | null
  writer: UIMessageStreamWriter<ChatUIMessage>
}) {
  return {
    listResources: tool({
      description:
        "List the project's ingested sources (id, title, type, status). Use " +
        "this to find a source to turn into a reference with addReference.",
      inputSchema: z.object({}),
      execute: async () => {
        const rows = await db
          .select({
            id: resources.id,
            title: resources.title,
            type: resources.type,
            status: resources.status,
          })
          .from(resources)
          .where(eq(resources.projectId, opts.projectId))
          .orderBy(desc(resources.createdAt))
        return {
          resources: rows.map((r) => ({
            resourceId: r.id,
            title: r.title,
            type: r.type,
            status: r.status,
          })),
        }
      },
    }),

    listReferences: tool({
      description:
        "List the project's existing references (referenceId, citationKey, and " +
        "a short label). Cite these with insertCitation; check here before " +
        "adding a duplicate reference.",
      inputSchema: z.object({}),
      execute: async () => {
        const refs = await getProjectReferences(opts.projectId)
        return {
          references: refs.map((r) => ({
            referenceId: r.id,
            citationKey: r.citationKey,
            label: r.label,
            resourceId: r.resourceId,
          })),
        }
      },
    }),

    addReference: tool({
      description:
        "Create a bibliographic reference for the project, stored as CSL-JSON. " +
        "Pass a resourceId to seed it from that source's metadata, and/or an " +
        "explicit `csl` patch to set/correct fields (type, title, author, " +
        "issued, container-title, publisher, DOI, URL …). Authors are CSL name " +
        "objects: [{ family, given }] or [{ literal }] for organisations; " +
        'issued is { "date-parts": [[year, month?, day?]] }. Returns the new ' +
        "referenceId you can pass to insertCitation.",
      inputSchema: z.object({
        resourceId: z
          .uuid()
          .nullable()
          .optional()
          .describe("A project source to seed the reference from."),
        csl: z
          .record(z.string(), z.unknown())
          .nullable()
          .optional()
          .describe("A CSL-JSON patch (merged over the source metadata)."),
      }),
      execute: async ({ resourceId, csl }) => {
        const ref = await createReference({
          projectId: opts.projectId,
          resourceId: resourceId ?? null,
          csl: (csl ?? null) as Record<string, unknown> | null,
        })
        return {
          referenceId: ref.id,
          citationKey: ref.citationKey,
          label: ref.label,
          csl: ref.csl,
        }
      },
    }),

    insertCitation: tool({
      description:
        "Insert an in-text citation for a reference at the cursor in the active " +
        "document section. Pass the referenceId (from addReference or " +
        "listReferences). The marker is bound to the reference and renders in " +
        "the project's citation style at export. Place it immediately after the " +
        "claim it supports.",
      inputSchema: z.object({
        referenceId: z
          .string()
          .uuid()
          .describe("The reference to cite (see listReferences/addReference)."),
      }),
      // Resolve the reference, then echo it; the client inserts the node.
      execute: async ({ referenceId }): Promise<InsertCitationOutput> => {
        if (!opts.activeSectionId) {
          return {
            referenceId,
            citationKey: "",
            label: "",
            applied: false,
            note: "No section is open, so the citation could not be inserted.",
          }
        }
        const refs = await getProjectReferences(opts.projectId)
        const ref = refs.find((r) => r.id === referenceId)
        if (!ref) {
          return {
            referenceId,
            citationKey: "",
            label: "",
            applied: false,
            note: "That reference doesn't exist in this project.",
          }
        }
        opts.writer.write({
          type: "data-applyCitation",
          transient: true,
          data: {
            referenceId: ref.id,
            citationKey: ref.citationKey,
            label: ref.label,
            sectionId: opts.activeSectionId,
          },
        })
        return {
          referenceId: ref.id,
          citationKey: ref.citationKey,
          label: ref.label,
          applied: true,
        }
      },
    }),
  }
}

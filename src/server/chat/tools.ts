import { tool, type UIMessageStreamWriter } from "ai"
import { z } from "zod"
import {
  type ChatUIMessage,
  formatLocator,
  type SourceData,
} from "@/lib/chat-types"
import { DEFAULT_TOP_K, retrieveChunks } from "@/server/retrieval"

/**
 * Assigns stable [n] citation numbers across all searchResources calls within a
 * single assistant turn, so the same chunk always wears the same marker no
 * matter how many times the model searches.
 */
export type CitationRegistry = {
  byChunk: Map<string, number>
  next: number
}

export function createCitationRegistry(): CitationRegistry {
  return { byChunk: new Map(), next: 1 }
}

/** Keep the snippet shown in the Sources UI compact; full text goes to the model. */
const SNIPPET_MAX = 320

/**
 * `searchResources` (PRD §7) — the RAG retrieval tool. It runs hybrid,
 * project-scoped retrieval, streams each newly-seen passage to the UI as a
 * `data-source` part (which persists in the message and powers the Sources
 * panel), and returns the passages to the model tagged with their citation ids.
 */
export function createSearchResourcesTool(opts: {
  projectId: string
  writer: UIMessageStreamWriter<ChatUIMessage>
  registry: CitationRegistry
}) {
  return tool({
    description:
      "Search the project's ingested sources for passages relevant to a query. " +
      "Returns passages each tagged with a citation id like [1]. Always call this " +
      "before making a factual claim, and call it again with a reformulated query " +
      "if the first results are thin.",
    inputSchema: z.object({
      query: z
        .string()
        .describe("A focused natural-language search query for the corpus."),
    }),
    execute: async ({ query }) => {
      const chunks = await retrieveChunks({
        projectId: opts.projectId,
        query,
        topK: DEFAULT_TOP_K,
      })

      if (chunks.length === 0) {
        return {
          results: [],
          note: "No matching passages found in this project's sources.",
        }
      }

      const results = chunks.map((chunk) => {
        let citation = opts.registry.byChunk.get(chunk.chunkId)
        if (citation == null) {
          citation = opts.registry.next++
          opts.registry.byChunk.set(chunk.chunkId, citation)

          const source: SourceData = {
            citation,
            chunkId: chunk.chunkId,
            resourceId: chunk.resourceId,
            resourceTitle: chunk.resourceTitle,
            resourceType: chunk.resourceType,
            sourceUrl: chunk.sourceUrl,
            locator: chunk.locator,
            snippet: chunk.content.slice(0, SNIPPET_MAX),
          }
          // Persisted data part (id enables reconciliation / dedupe in the UI).
          opts.writer.write({
            type: "data-source",
            id: chunk.chunkId,
            data: source,
          })
        }

        return {
          id: citation,
          title: chunk.resourceTitle,
          locator: formatLocator(chunk.locator) ?? undefined,
          content: chunk.content,
        }
      })

      return { results }
    },
  })
}

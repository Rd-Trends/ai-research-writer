import { sql } from "drizzle-orm"
import { db } from "@/db"
import type { ChunkLocator, ResourceType } from "@/db/schema/app"
import { embedText } from "@/lib/embeddings"

/**
 * Hybrid, project-scoped retrieval (PRD §6).
 *
 * Runs vector similarity (pgvector cosine, HNSW) AND Postgres full-text search
 * over the same chunks, then fuses the two ranked lists with Reciprocal Rank
 * Fusion so we get recall on both semantic and exact-keyword matches. Every
 * query is hard-filtered by `projectId` — multi-tenant isolation is
 * non-negotiable (AGENTS.md hard rule #2). Ownership of the project is verified
 * by the caller before we get here.
 *
 * Cross-encoder reranking (Cohere/Voyage) is the precision step in PRD §6 and
 * is deferred to M6; RRF over the two recall sources is the M2 deliverable.
 */

/** How many candidates to pull from each retrieval arm before fusing. */
const CANDIDATES_PER_ARM = 20
/** RRF dampening constant; 60 is the value from the original RRF paper. */
const RRF_K = 60
/** Default number of fused chunks handed to the model as context. */
export const DEFAULT_TOP_K = 8

export type RetrievedChunk = {
  chunkId: string
  resourceId: string
  resourceTitle: string
  resourceType: ResourceType
  sourceUrl: string | null
  locator: ChunkLocator | null
  content: string
  /** Fused RRF score (higher is better); for observability/debugging. */
  score: number
}

type ArmRow = {
  chunk_id: string
  resource_id: string
  resource_title: string
  resource_type: ResourceType
  source_url: string | null
  locator: ChunkLocator | null
  content: string
}

/**
 * Retrieve the top-k chunks for `query` within a single project. Returns [] when
 * the corpus has nothing relevant — callers (and the model) treat that as
 * "not in your sources" rather than guessing.
 */
export async function retrieveChunks(opts: {
  projectId: string
  query: string
  topK?: number
}): Promise<RetrievedChunk[]> {
  const query = opts.query.trim()
  if (!query) return []
  const topK = opts.topK ?? DEFAULT_TOP_K

  const [vectorRows, ftsRows] = await Promise.all([
    vectorSearch(opts.projectId, query),
    fullTextSearch(opts.projectId, query),
  ])

  return reciprocalRankFusion(vectorRows, ftsRows, topK)
}

async function vectorSearch(
  projectId: string,
  query: string
): Promise<ArmRow[]> {
  const embedding = await embedText(query)
  // pgvector accepts a bracketed list as text and casts it to `vector`.
  const vector = `[${embedding.join(",")}]`

  const rows = await db.execute<ArmRow>(sql`
    select
      c.id as chunk_id,
      c.resource_id as resource_id,
      r.title as resource_title,
      r.type as resource_type,
      r.source_url as source_url,
      c.locator as locator,
      c.content as content
    from chunks c
    join resources r on r.id = c.resource_id
    where c.project_id = ${projectId}::uuid
      and c.embedding is not null
    order by c.embedding <=> ${vector}::vector
    limit ${CANDIDATES_PER_ARM}
  `)
  return rows as unknown as ArmRow[]
}

async function fullTextSearch(
  projectId: string,
  query: string
): Promise<ArmRow[]> {
  // `websearch_to_tsquery` tolerates raw user input (quotes, OR, -negation)
  // without throwing on malformed tsquery syntax.
  const rows = await db.execute<ArmRow>(sql`
    select
      c.id as chunk_id,
      c.resource_id as resource_id,
      r.title as resource_title,
      r.type as resource_type,
      r.source_url as source_url,
      c.locator as locator,
      c.content as content
    from chunks c
    join resources r on r.id = c.resource_id
    where c.project_id = ${projectId}::uuid
      and to_tsvector('english', c.content) @@ websearch_to_tsquery('english', ${query})
    order by ts_rank(to_tsvector('english', c.content), websearch_to_tsquery('english', ${query})) desc
    limit ${CANDIDATES_PER_ARM}
  `)
  return rows as unknown as ArmRow[]
}

/**
 * Reciprocal Rank Fusion: a chunk's fused score is the sum, over each list it
 * appears in, of 1 / (RRF_K + rank). Rewards chunks that rank highly in either
 * arm and especially those that appear in both.
 */
function reciprocalRankFusion(
  vectorRows: ArmRow[],
  ftsRows: ArmRow[],
  topK: number
): RetrievedChunk[] {
  const scores = new Map<string, number>()
  const byId = new Map<string, ArmRow>()

  for (const list of [vectorRows, ftsRows]) {
    list.forEach((row, index) => {
      byId.set(row.chunk_id, row)
      const prev = scores.get(row.chunk_id) ?? 0
      scores.set(row.chunk_id, prev + 1 / (RRF_K + index + 1))
    })
  }

  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([chunkId, score]) => {
      const row = byId.get(chunkId)!
      return {
        chunkId,
        resourceId: row.resource_id,
        resourceTitle: row.resource_title,
        resourceType: row.resource_type,
        sourceUrl: row.source_url,
        locator: row.locator,
        content: row.content,
        score,
      }
    })
}

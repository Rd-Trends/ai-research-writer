import { createOpenAI } from "@ai-sdk/openai"
import { embed, embedMany } from "ai"
import { EMBEDDING_DIMENSIONS } from "@/db/schema/app"

/**
 * Embedding model is fixed and load-bearing: its output dimensionality MUST
 * equal `EMBEDDING_DIMENSIONS` (the pgvector column width). Swapping models
 * means re-embedding the whole corpus (PRD §9). text-embedding-3-small emits
 * 1536-dim vectors.
 */
export const EMBEDDING_MODEL_ID = "text-embedding-3-small"

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY })
const model = openai.embedding(EMBEDDING_MODEL_ID)

/** Embed a single value (e.g. a search query). */
export async function embedText(value: string): Promise<number[]> {
  const { embedding } = await embed({ model, value })
  assertDimensions(embedding)
  return embedding
}

/** Embed many chunks in one batched call. */
export async function embedTexts(values: string[]): Promise<number[][]> {
  if (values.length === 0) return []
  const { embeddings } = await embedMany({ model, values })
  for (const e of embeddings) assertDimensions(e)
  return embeddings
}

function assertDimensions(vec: number[]): void {
  if (vec.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Embedding dimension mismatch: got ${vec.length}, expected ${EMBEDDING_DIMENSIONS}. ` +
        `The model and the pgvector column are out of sync.`
    )
  }
}

import { eq } from "drizzle-orm"
import { db } from "@/db"
import { chunks, resources } from "@/db/schema/app"
import { EMBEDDING_MODEL_ID, embedTexts } from "@/lib/embeddings"
import { getObject } from "../storage"
import { chunkBlocks } from "./chunk"
import { extractDocx, extractPdf, extractUrl, IngestError } from "./extract"
import type { ExtractedDoc } from "./types"

/** OpenAI caps batch size/tokens per request; embed in modest batches. */
const EMBED_BATCH = 96

/**
 * The full ingestion pipeline for one resource (PRD §6): extract with locators
 * → structure-aware chunk → embed → store in pgvector. Runs off the request
 * path inside the worker. Updates the resource status throughout and records a
 * recoverable error message on failure.
 */
export async function ingestResource(resourceId: string): Promise<void> {
  const [resource] = await db
    .select()
    .from(resources)
    .where(eq(resources.id, resourceId))

  if (!resource) {
    console.warn(`[ingest] resource ${resourceId} not found; skipping`)
    return
  }

  await db
    .update(resources)
    .set({ status: "processing", error: null })
    .where(eq(resources.id, resourceId))

  try {
    const doc = await extract(resource)

    const prepared = chunkBlocks(doc.blocks)
    if (prepared.length === 0) {
      throw new IngestError("No content to index after chunking.", "empty")
    }

    // Re-ingest is idempotent: clear any previous chunks first.
    await db.delete(chunks).where(eq(chunks.resourceId, resourceId))

    for (let i = 0; i < prepared.length; i += EMBED_BATCH) {
      const batch = prepared.slice(i, i + EMBED_BATCH)
      const vectors = await embedTexts(batch.map((c) => c.content))
      await db.insert(chunks).values(
        batch.map((c, j) => ({
          resourceId: resource.id,
          projectId: resource.projectId,
          content: c.content,
          locator: c.locator,
          chunkIndex: c.chunkIndex,
          embedding: vectors[j],
          embeddingModel: EMBEDDING_MODEL_ID,
        }))
      )
    }

    // Merge any metadata we recovered during extraction (feeds CSL later).
    const metadata = { ...(resource.metadata ?? {}), ...doc.metadata }

    await db
      .update(resources)
      .set({ status: "ready", error: null, metadata })
      .where(eq(resources.id, resourceId))

    console.log(
      `[ingest] resource ${resourceId} ready: ${prepared.length} chunks`
    )
  } catch (err) {
    const message =
      err instanceof IngestError
        ? err.message
        : `Ingestion failed: ${(err as Error).message}`
    await db
      .update(resources)
      .set({ status: "failed", error: message })
      .where(eq(resources.id, resourceId))
    console.error(`[ingest] resource ${resourceId} failed:`, err)
    throw err // let pg-boss apply its retry policy
  }
}

async function extract(resource: {
  type: string
  storageKey: string | null
  sourceUrl: string | null
}): Promise<ExtractedDoc> {
  switch (resource.type) {
    case "pdf": {
      if (!resource.storageKey)
        throw new IngestError("Missing file.", "no_file")
      return extractPdf(await getObject(resource.storageKey))
    }
    case "docx": {
      if (!resource.storageKey)
        throw new IngestError("Missing file.", "no_file")
      return extractDocx(await getObject(resource.storageKey))
    }
    case "url": {
      if (!resource.sourceUrl) throw new IngestError("Missing URL.", "no_url")
      return extractUrl(resource.sourceUrl)
    }
    default:
      throw new IngestError(
        `Unsupported resource type: ${resource.type}`,
        "unsupported"
      )
  }
}

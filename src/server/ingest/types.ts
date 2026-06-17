import type { ChunkLocator, ResourceMetadata } from "@/db/schema/app"

/**
 * A contiguous span of extracted text carrying the locator info known at
 * extraction time (PDF page, or DOCX/URL heading). The chunker turns these
 * into embeddable chunks while preserving the locator so citations point back
 * precisely (PRD §6).
 */
export type ExtractedBlock = {
  text: string
  page?: number
  heading?: string
}

export type ExtractedDoc = {
  blocks: ExtractedBlock[]
  metadata: ResourceMetadata
}

export type PreparedChunk = {
  content: string
  locator: ChunkLocator
  chunkIndex: number
}

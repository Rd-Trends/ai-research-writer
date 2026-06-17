import type { ExtractedBlock, PreparedChunk } from "./types"

/**
 * Structure-aware chunking (PRD §6): split on headings/paragraphs and pack into
 * ~500–1000 token chunks with light overlap. We approximate tokens by
 * characters (~4 chars/token), so the target window is ~3000 chars (~750
 * tokens) with ~400 chars (~100 tokens) of overlap carried between chunks.
 *
 * Each emitted chunk keeps the locator of the block it starts in, plus the
 * global character offsets, so a citation can resolve to { page|heading, offset }.
 */
const TARGET_CHARS = 3000
const OVERLAP_CHARS = 400
/** Don't emit a trailing sliver as its own chunk; fold it into the previous. */
const MIN_TAIL_CHARS = 200

type Paragraph = {
  text: string
  page?: number
  heading?: string
  /** Offset of this paragraph within the whole document's concatenated text. */
  charStart: number
}

function splitParagraphs(blocks: ExtractedBlock[]): Paragraph[] {
  const paragraphs: Paragraph[] = []
  let cursor = 0
  for (const block of blocks) {
    const parts = block.text
      .split(/\n\s*\n+/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean)
    for (const text of parts) {
      paragraphs.push({
        text,
        page: block.page,
        heading: block.heading,
        charStart: cursor,
      })
      cursor += text.length + 2 // account for the paragraph separator
    }
  }
  return paragraphs
}

export function chunkBlocks(blocks: ExtractedBlock[]): PreparedChunk[] {
  const paragraphs = splitParagraphs(blocks)
  const chunks: PreparedChunk[] = []

  let current: Paragraph[] = []
  let currentLen = 0

  const flush = () => {
    if (current.length === 0) return
    const head = current[0]
    const content = current.map((p) => p.text).join("\n\n")
    const charStart = head.charStart
    chunks.push({
      content,
      chunkIndex: chunks.length,
      locator: {
        page: head.page,
        heading: head.heading,
        charStart,
        charEnd: charStart + content.length,
      },
    })
  }

  for (const para of paragraphs) {
    // A single oversized paragraph: hard-split it on sentence boundaries.
    if (para.text.length > TARGET_CHARS) {
      flush()
      current = []
      currentLen = 0
      for (const piece of hardSplit(para)) {
        chunks.push({
          content: piece.text,
          chunkIndex: chunks.length,
          locator: {
            page: piece.page,
            heading: piece.heading,
            charStart: piece.charStart,
            charEnd: piece.charStart + piece.text.length,
          },
        })
      }
      continue
    }

    if (currentLen + para.text.length > TARGET_CHARS && current.length > 0) {
      flush()
      // Start the next chunk with an overlap tail from the one we just closed.
      const overlap = takeOverlap(current)
      current = overlap
      currentLen = overlap.reduce((n, p) => n + p.text.length, 0)
    }

    current.push(para)
    currentLen += para.text.length
  }

  // Fold a tiny trailing chunk back into its predecessor for cleaner retrieval.
  if (currentLen < MIN_TAIL_CHARS && chunks.length > 0 && current.length > 0) {
    const prev = chunks[chunks.length - 1]
    const tail = current.map((p) => p.text).join("\n\n")
    prev.content = `${prev.content}\n\n${tail}`
    prev.locator.charEnd = (prev.locator.charStart ?? 0) + prev.content.length
  } else {
    flush()
  }

  return chunks.map((c, i) => ({ ...c, chunkIndex: i }))
}

/** Keep trailing paragraphs that fit within the overlap budget. */
function takeOverlap(paras: Paragraph[]): Paragraph[] {
  const overlap: Paragraph[] = []
  let len = 0
  for (let i = paras.length - 1; i >= 0; i--) {
    const p = paras[i]
    if (len + p.text.length > OVERLAP_CHARS) break
    overlap.unshift(p)
    len += p.text.length
  }
  return overlap
}

/** Split an oversized paragraph into windows on sentence boundaries. */
function hardSplit(para: Paragraph): Paragraph[] {
  const sentences = para.text.match(/[^.!?]+[.!?]+|\S+$/g) ?? [para.text]
  const out: Paragraph[] = []
  let buf = ""
  let offset = para.charStart
  for (const s of sentences) {
    if (buf.length + s.length > TARGET_CHARS && buf) {
      out.push({ ...para, text: buf.trim(), charStart: offset })
      offset += buf.length
      buf = ""
    }
    buf += s
  }
  if (buf.trim()) out.push({ ...para, text: buf.trim(), charStart: offset })
  return out
}

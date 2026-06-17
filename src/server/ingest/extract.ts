import { Readability } from "@mozilla/readability"
import { JSDOM } from "jsdom"
import mammoth from "mammoth"
import { extractText, getDocumentProxy, getMeta } from "unpdf"
import type { ResourceMetadata } from "@/db/schema/app"
import type { ExtractedBlock, ExtractedDoc } from "./types"

/**
 * Extraction turns a raw source into locator-carrying text blocks (PRD §5.1,
 * §6). Each extractor preserves the structure that lets a citation point back:
 *   - PDF  → one block per page, with the page number.
 *   - DOCX → blocks grouped under their nearest heading.
 *   - URL  → readability main content, blocks under headings.
 */

export async function extractPdf(bytes: Uint8Array): Promise<ExtractedDoc> {
  const pdf = await getDocumentProxy(bytes)
  const [{ text: pages }, meta] = await Promise.all([
    extractText(pdf, { mergePages: false }),
    getMeta(pdf).catch(() => null),
  ])

  const blocks: ExtractedBlock[] = pages
    .map((text, i) => ({ text: text.trim(), page: i + 1 }))
    .filter((b) => b.text.length > 0)

  if (blocks.length === 0) {
    // No extractable text layer — almost certainly a scanned PDF needing OCR.
    throw new IngestError(
      "No extractable text found. This looks like a scanned PDF; OCR is not yet supported.",
      "no_text_layer"
    )
  }

  const info = meta?.info ?? {}
  const metadata: ResourceMetadata = clean({
    title: info.Title,
    author: info.Author,
    publisher: info.Producer,
    year: parseYear(info.CreationDate),
  })

  return { blocks, metadata }
}

export async function extractDocx(bytes: Uint8Array): Promise<ExtractedDoc> {
  const { value: html } = await mammoth.convertToHtml({
    buffer: Buffer.from(bytes),
  })
  const blocks = htmlToBlocks(html)
  if (blocks.length === 0) {
    throw new IngestError("The document contained no readable text.", "empty")
  }
  return { blocks, metadata: {} }
}

export async function extractUrl(url: string): Promise<ExtractedDoc> {
  let res: Response
  try {
    res = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; AIResearchWriter/1.0)",
      },
      redirect: "follow",
    })
  } catch (e) {
    throw new IngestError(
      `Could not fetch the URL: ${(e as Error).message}`,
      "fetch_failed"
    )
  }
  if (!res.ok) {
    throw new IngestError(
      `Fetch failed with status ${res.status}.`,
      "fetch_failed"
    )
  }

  const html = await res.text()
  const dom = new JSDOM(html, { url })
  const reader = new Readability(dom.window.document)
  const article = reader.parse()

  if (!article?.content) {
    throw new IngestError(
      "Could not extract readable content from the page.",
      "no_content"
    )
  }

  // Re-parse the cleaned article HTML so we can keep heading structure.
  const articleDom = new JSDOM(article.content)
  const blocks = htmlToBlocks(articleDom.window.document.body.innerHTML)

  const metadata: ResourceMetadata = clean({
    title: article.title ?? undefined,
    author: article.byline ?? undefined,
    publisher: article.siteName ?? new URL(url).hostname,
    url,
  })

  return { blocks, metadata }
}

/** Walk block-level HTML, grouping paragraph text under the nearest heading. */
function htmlToBlocks(html: string): ExtractedBlock[] {
  const { document } = new JSDOM(`<body>${html}</body>`).window
  const blocks: ExtractedBlock[] = []
  let heading: string | undefined
  let buffer: string[] = []

  const flush = () => {
    const text = buffer.join("\n\n").trim()
    if (text) blocks.push({ text, heading })
    buffer = []
  }

  for (const el of Array.from(document.body.querySelectorAll("*"))) {
    const tag = el.tagName.toLowerCase()
    if (/^h[1-6]$/.test(tag)) {
      flush()
      heading = el.textContent?.replace(/\s+/g, " ").trim() || heading
    } else if (tag === "p" || tag === "li" || tag === "blockquote") {
      const text = el.textContent?.replace(/\s+/g, " ").trim()
      if (text) buffer.push(text)
    }
  }
  flush()

  // Fallback: no structured blocks (e.g. flat text) → use the whole body text.
  if (blocks.length === 0) {
    const text = document.body.textContent?.replace(/\s+/g, " ").trim()
    if (text) blocks.push({ text })
  }
  return blocks
}

export class IngestError extends Error {
  constructor(
    message: string,
    public code: string
  ) {
    super(message)
    this.name = "IngestError"
  }
}

function parseYear(date: unknown): string | undefined {
  if (typeof date !== "string") return undefined
  // PDF dates look like "D:20230115...".
  const m = date.match(/(\d{4})/)
  return m ? m[1] : undefined
}

function clean(meta: ResourceMetadata): ResourceMetadata {
  return Object.fromEntries(
    Object.entries(meta).filter(([, v]) => v != null && v !== "")
  ) as ResourceMetadata
}

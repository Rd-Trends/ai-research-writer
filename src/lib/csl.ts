import type { ReferenceFormat, ResourceMetadata } from "@/db/schema/app"

/**
 * CSL-JSON is the canonical bibliographic format (PRD §5.4). We store references
 * as CSL-JSON and render them through citeproc against a CSL style — we never
 * hand-roll APA/MLA formatting (AGENTS hard rule #3). This file is the
 * client-safe contract: the type, a metadata→CSL converter, and a citation-key
 * generator. The citeproc engine itself is server-only (`src/server/citation`).
 */

/** A CSL-JSON name part (author, editor, …). */
export type CslName = {
  family?: string
  given?: string
  /** A name that shouldn't be split into family/given (e.g. an organisation). */
  literal?: string
}

/** A CSL-JSON date, using the `date-parts` representation citeproc expects. */
export type CslDate = {
  "date-parts"?: number[][]
  raw?: string
  literal?: string
}

/**
 * The structured CSL fields we read/write directly. Kept free of an index
 * signature so the typed accessors below resolve (an index signature makes
 * `Omit`/`Pick` collapse the named fields). `CslJson` adds the `id` and an
 * open-ended passthrough for any other valid CSL field.
 */
export type CslData = {
  type: CslItemType
  title?: string
  author?: CslName[]
  editor?: CslName[]
  issued?: CslDate
  "container-title"?: string
  publisher?: string
  "publisher-place"?: string
  page?: string
  volume?: string
  issue?: string
  DOI?: string
  URL?: string
  ISBN?: string
  ISSN?: string
  accessed?: CslDate
  abstract?: string
}

/**
 * A CSL-JSON item. Intentionally permissive: CSL defines dozens of fields and we
 * only type the ones we set, while allowing any other valid field to pass
 * through to citeproc untouched.
 */
export type CslJson = CslData & {
  id: string
  [key: string]: unknown
}

/** The subset of CSL item types we surface in the UI. */
export const CSL_ITEM_TYPES = [
  "article-journal",
  "book",
  "chapter",
  "paper-conference",
  "report",
  "webpage",
  "thesis",
  "document",
] as const
export type CslItemType = (typeof CSL_ITEM_TYPES)[number]

export const CSL_ITEM_TYPE_LABELS: Record<CslItemType, string> = {
  "article-journal": "Journal article",
  book: "Book",
  chapter: "Book chapter",
  "paper-conference": "Conference paper",
  report: "Report",
  webpage: "Web page",
  thesis: "Thesis",
  document: "Document",
}

/** Human label for a reference format, used in the UI. */
export const REFERENCE_FORMAT_LABELS: Record<ReferenceFormat, string> = {
  apa: "APA",
  mla: "MLA",
  chicago: "Chicago",
  ieee: "IEEE",
  harvard: "Harvard",
  vancouver: "Vancouver",
}

/**
 * Parse a free-text author string ("Jane Smith", "Smith, J.", "A. Turing and
 * J. von Neumann") into CSL name parts. Best-effort: the canonical data is the
 * stored CSL-JSON, which the user can correct. Splits on "and"/";"/"&".
 */
export function parseAuthors(input: string | undefined): CslName[] {
  if (!input?.trim()) return []
  return input
    .split(/\s*(?:;|&|\band\b)\s*/i)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map(parseOneName)
}

function parseOneName(name: string): CslName {
  // "Family, Given" form.
  if (name.includes(",")) {
    const [family, given] = name.split(",", 2).map((s) => s.trim())
    return given ? { family, given } : { family }
  }
  // "Given Family" form: last whitespace-delimited token is the family name.
  const parts = name.split(/\s+/)
  if (parts.length === 1) return { literal: parts[0] }
  const family = parts.pop() as string
  return { family, given: parts.join(" ") }
}

/** Build a CSL date from a year-ish string ("2020", "2020-05"). */
export function yearToCslDate(year: string | undefined): CslDate | undefined {
  if (!year) return undefined
  const match = year.match(/(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?/)
  if (!match) return { raw: year }
  const parts = [Number(match[1])]
  if (match[2]) parts.push(Number(match[2]))
  if (match[3]) parts.push(Number(match[3]))
  return { "date-parts": [parts] }
}

/**
 * Convert a resource's extracted metadata into CSL-JSON so a reference can be
 * created from a source with one click / tool call (PRD §5.4 — "add a reference
 * from a resource's metadata"). `id` is filled in by the caller (the citation
 * key). URL resources default to `webpage`; everything else to `document` —
 * the user can refine the type and fields afterwards.
 */
export function resourceMetadataToCsl(opts: {
  metadata: ResourceMetadata | null
  fallbackTitle: string
  resourceType: "pdf" | "docx" | "url"
  sourceUrl: string | null
}): CslData {
  const m = opts.metadata ?? {}
  const type: CslItemType = opts.resourceType === "url" ? "webpage" : "document"
  const authors = parseAuthors(m.author)
  const csl: CslData = {
    type,
    title: m.title?.trim() || opts.fallbackTitle,
  }
  if (authors.length) csl.author = authors
  const issued = yearToCslDate(m.year)
  if (issued) csl.issued = issued
  if (m.publisher?.trim()) csl.publisher = m.publisher.trim()
  const url = m.url?.trim() || opts.sourceUrl
  if (url) {
    csl.URL = url
    csl.accessed = todayCslDate()
  }
  return csl
}

function todayCslDate(): CslDate {
  const now = new Date()
  return {
    "date-parts": [[now.getFullYear(), now.getMonth() + 1, now.getDate()]],
  }
}

/**
 * Derive a stable, human-ish citation key (e.g. "smith2020", "smith2020a") from
 * a reference. The caller dedupes by suffixing a/b/c. Keys are an internal
 * handle — the rendered citation always comes from citeproc.
 */
export function makeCitationKey(csl: CslData): string {
  const first = csl.author?.[0]
  const namePart = (
    first?.family ||
    first?.literal ||
    csl.title ||
    "ref"
  )
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16)
  const year = csl.issued?.["date-parts"]?.[0]?.[0]
  return `${namePart || "ref"}${year ?? ""}`
}

/**
 * A short, human-readable in-text label for the editor chip — author-year, or a
 * title fallback. This is a *provisional* display only; the authoritative
 * in-text citation is produced by citeproc in the project's style at export
 * (M5), where numeric styles (IEEE/Vancouver) get document-order numbering.
 */
export function provisionalInTextLabel(csl: CslData): string {
  const first = csl.author?.[0]
  const name = first?.family || first?.literal || shortTitle(csl.title)
  const year = csl.issued?.["date-parts"]?.[0]?.[0]
  if (name && year) return `${name}, ${year}`
  if (name) return name
  return year ? String(year) : "citation"
}

function shortTitle(title: string | undefined): string | undefined {
  if (!title) return undefined
  const words = title.split(/\s+/).slice(0, 3).join(" ")
  return words.length < title.length ? `${words}…` : words
}

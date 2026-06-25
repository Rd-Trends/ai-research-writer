import CSL from "citeproc"
import type { ReferenceFormat } from "@/db/schema/app"
import type { CslJson } from "@/lib/csl"
// CSL assets are bundled as raw strings (Vite `?raw`). This module is
// server-only; the styles + locale never reach the browser bundle.
import apa from "./assets/apa.csl?raw"
import chicago from "./assets/chicago.csl?raw"
import harvard from "./assets/harvard.csl?raw"
import ieee from "./assets/ieee.csl?raw"
import localeEnUS from "./assets/locales-en-US.xml?raw"
import mla from "./assets/mla.csl?raw"
import vancouver from "./assets/vancouver.csl?raw"

/**
 * citeproc rendering (PRD §5.4, AGENTS hard rule #3). References are CSL-JSON;
 * formatting always goes through citeproc against a bundled CSL style — we never
 * hand-build APA/MLA strings. This is the engine M4 (bibliography preview,
 * in-text citations) and M5 (export bibliography) both build on.
 */

const STYLE_XML: Record<ReferenceFormat, string> = {
  apa,
  mla,
  chicago,
  ieee,
  harvard,
  vancouver,
}

/** One formatted bibliography entry, in document/registration order. */
export type FormattedBibEntry = {
  id: string
  /** citeproc HTML (the `<div class="csl-entry">…</div>` body, unwrapped). */
  html: string
  /** Plain-text fallback (tags stripped) for non-HTML targets. */
  text: string
}

export type FormattedReferences = {
  bibliography: FormattedBibEntry[]
  /** In-text citation per reference id, in the order supplied (numeric styles
   * number 1..n by this order). Reuse for a panel preview / export. */
  inText: Record<string, string>
}

function buildEngine(format: ReferenceFormat, items: CslJson[]) {
  const byId = new Map(items.map((it) => [it.id, it]))
  const sys = {
    // We bundle only en-US; return it for any requested locale (incl. "us",
    // which citeproc requires a value for).
    retrieveLocale: () => localeEnUS,
    retrieveItem: (id: string) => {
      const item = byId.get(id)
      if (!item) throw new Error(`Unknown citation item: ${id}`)
      return item as unknown as Record<string, unknown>
    },
  }
  return new CSL.Engine(sys, STYLE_XML[format], "en-US")
}

/**
 * Format a set of references in the given style: a full bibliography plus an
 * in-text marker per reference. `items` order is significant for numeric styles
 * (IEEE/Vancouver), which number entries by the order they're first cited.
 */
export function formatReferences(
  format: ReferenceFormat,
  items: CslJson[]
): FormattedReferences {
  if (items.length === 0) return { bibliography: [], inText: {} }

  const engine = buildEngine(format, items)
  const ids = items.map((it) => it.id)
  engine.updateItems(ids)

  // In-text: register each reference as its own single-item cluster, in order,
  // so numeric styles assign sequential numbers and author-date styles resolve
  // disambiguation across the whole set.
  const inText: Record<string, string> = {}
  const pre: [string, number][] = []
  ids.forEach((id, index) => {
    const citationID = `cite-${index}`
    const [, changed] = engine.processCitationCluster(
      {
        citationID,
        citationItems: [{ id }],
        properties: { noteIndex: 0 },
      },
      pre.slice(),
      []
    )
    // The output for our cluster is the entry at our document index.
    const entry = changed.find((c) => c[0] === index)
    if (entry) inText[id] = stripTags(entry[1])
    pre.push([citationID, 0])
  })

  // Bibliography: ordered to match the style's sort; map entries to their ids.
  const [meta, entries] = engine.makeBibliography()
  const entryIds = meta.entry_ids.map((group) => group[0])
  const bibliography: FormattedBibEntry[] = entries.map((html, i) => ({
    id: entryIds[i] ?? ids[i],
    html: unwrapEntry(html),
    text: stripTags(html),
  }))

  return { bibliography, inText }
}

/** Strip the `<div class="csl-entry">…</div>` wrapper citeproc adds. */
function unwrapEntry(html: string): string {
  return html
    .replace(/^\s*<div[^>]*class="csl-entry"[^>]*>/, "")
    .replace(/<\/div>\s*$/, "")
    .trim()
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ")
    .trim()
}

/** Decode the handful of HTML entities citeproc emits (e.g. `&#38;` → `&`). */
function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCharCode(parseInt(n, 16))
    )
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
}

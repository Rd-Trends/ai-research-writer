/**
 * Minimal ambient types for citeproc-js (the `citeproc` package ships no types).
 * Only the surface we use is declared; see https://citeproc-js.readthedocs.io.
 */
declare module "citeproc" {
  export interface CiteprocSys {
    /** Return the locale XML for an RFC-5646 tag, or a falsy value if absent. */
    retrieveLocale(lang: string): string
    /** Return the CSL-JSON item for an id. */
    retrieveItem(id: string): Record<string, unknown>
  }

  export interface BibliographyMeta {
    entry_ids: string[][]
    bibliography_errors: string[]
    maxoffset: number
    [key: string]: unknown
  }

  export interface Citation {
    citationID?: string
    citationItems: { id: string; locator?: string; label?: string }[]
    properties: { noteIndex: number }
  }

  /** [indexInDocument, formattedHtml, citationID?] */
  export type CitationOutput = [number, string, string?]

  export class Engine {
    constructor(
      sys: CiteprocSys,
      style: string,
      lang?: string,
      forceLang?: boolean
    )
    updateItems(ids: string[]): void
    makeBibliography(): [BibliographyMeta, string[]]
    processCitationCluster(
      citation: Citation,
      citationsPre: [string, number][],
      citationsPost: [string, number][]
    ): [{ bibchange: boolean }, CitationOutput[]]
  }

  const CSL: { Engine: typeof Engine; PROCESSOR_VERSION: string }
  export default CSL
}

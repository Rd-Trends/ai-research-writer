import { describe, expect, it } from "vitest"
import type { CslJson } from "@/lib/csl"
import { formatReferences } from "./engine"

const items: CslJson[] = [
  {
    id: "vaswani2017",
    type: "article-journal",
    title: "Attention is all you need",
    author: [
      { family: "Vaswani", given: "Ashish" },
      { family: "Shazeer", given: "Noam" },
    ],
    issued: { "date-parts": [[2017]] },
    "container-title": "NeurIPS",
    volume: "30",
  },
  {
    id: "goodfellow2016",
    type: "book",
    title: "Deep Learning",
    author: [{ family: "Goodfellow", given: "Ian" }],
    issued: { "date-parts": [[2016]] },
    publisher: "MIT Press",
  },
]

describe("formatReferences", () => {
  it("returns empty output for no references", () => {
    expect(formatReferences("apa", [])).toEqual({
      bibliography: [],
      inText: {},
    })
  })

  it("renders APA in-text as author-year and a sorted bibliography", () => {
    const { inText, bibliography } = formatReferences("apa", items)
    expect(inText.vaswani2017).toContain("Vaswani")
    expect(inText.vaswani2017).toContain("2017")
    // citeproc emits "&" not the raw entity in stripped text.
    expect(inText.vaswani2017).not.toContain("&#38;")
    // APA sorts the bibliography alphabetically (Goodfellow before Vaswani).
    expect(bibliography.map((e) => e.id)).toEqual([
      "goodfellow2016",
      "vaswani2017",
    ])
    const vaswani = bibliography.find((e) => e.id === "vaswani2017")
    expect(vaswani?.text).toContain("Attention is all you need")
    // Bibliography HTML is unwrapped (no outer csl-entry div).
    expect(vaswani?.html).not.toContain("csl-entry")
  })

  it("numbers IEEE citations by registration order", () => {
    const { inText, bibliography } = formatReferences("ieee", items)
    expect(inText.vaswani2017).toBe("[1]")
    expect(inText.goodfellow2016).toBe("[2]")
    // Numeric styles keep the bibliography in citation order.
    expect(bibliography.map((e) => e.id)).toEqual([
      "vaswani2017",
      "goodfellow2016",
    ])
  })

  it("formats Vancouver with parenthetical numbers", () => {
    const { inText } = formatReferences("vancouver", items)
    expect(inText.vaswani2017).toBe("(1)")
    expect(inText.goodfellow2016).toBe("(2)")
  })
})

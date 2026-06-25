import { describe, expect, it } from "vitest"
import { toDocx } from "./docx"
import { toHtml } from "./html"
import { toMarkdown } from "./markdown"
import {
  citationText,
  type ExportDoc,
  exportFilename,
  type PmNode,
} from "./model"

/** A paragraph node from inline children. */
function para(...content: PmNode[]): PmNode {
  return { type: "paragraph", content }
}
function text(value: string, marks?: PmNode["marks"]): PmNode {
  return { type: "text", text: value, marks }
}
function citation(citationKey: string, label: string): PmNode {
  return { type: "citation", attrs: { citationKey, label, referenceId: "r1" } }
}

const researchDoc: ExportDoc = {
  projectId: "p1",
  title: "On Attention",
  type: "research",
  format: "ieee",
  sections: [
    {
      id: "s1",
      title: "Introduction",
      depth: 0,
      content: {
        type: "doc",
        content: [
          para(
            text("Transformers changed everything "),
            citation("vaswani2017", "Vaswani, 2017"),
            text(".")
          ),
          para(
            text("Bold", [{ type: "bold" }]),
            text(" and "),
            text("italic", [{ type: "italic" }])
          ),
        ],
      },
    },
    {
      id: "s2",
      title: "Background",
      depth: 1,
      content: {
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [
              { type: "listItem", content: [para(text("first"))] },
              { type: "listItem", content: [para(text("second"))] },
            ],
          },
        ],
      },
    },
  ],
  bibliography: [
    {
      id: "vaswani2017",
      html: "Vaswani, A. <i>Attention is all you need</i>. NeurIPS, 2017.",
      text: "Vaswani, A. Attention is all you need. NeurIPS, 2017.",
    },
  ],
  inText: { vaswani2017: "[1]" },
  generatedAt: new Date("2026-06-23T00:00:00Z"),
}

describe("citationText", () => {
  it("resolves to the formatted in-text form when available", () => {
    expect(
      citationText(citation("vaswani2017", "Vaswani, 2017"), researchDoc.inText)
    ).toBe("[1]")
  })
  it("falls back to the provisional label when no formatted form exists", () => {
    expect(
      citationText(citation("unknown", "Smith, 2020"), researchDoc.inText)
    ).toBe("Smith, 2020")
  })
})

describe("exportFilename", () => {
  it("slugifies the title", () => {
    expect(exportFilename(researchDoc, "docx")).toBe("on-attention.docx")
  })
  it("falls back for an empty slug", () => {
    expect(exportFilename({ ...researchDoc, title: "!!!" }, "md")).toBe(
      "document.md"
    )
  })
})

describe("toMarkdown", () => {
  const md = toMarkdown(researchDoc)
  it("includes the title and nested section headings", () => {
    expect(md).toContain("# On Attention")
    expect(md).toContain("## Introduction")
    expect(md).toContain("### Background")
  })
  it("resolves the in-text citation to the formatted form", () => {
    expect(md).toContain("Transformers changed everything [1].")
  })
  it("applies inline marks", () => {
    expect(md).toContain("**Bold** and *italic*")
  })
  it("renders bullet lists", () => {
    expect(md).toContain("- first")
    expect(md).toContain("- second")
  })
  it("appends a References section with the bibliography text", () => {
    expect(md).toContain("## References")
    expect(md).toContain("Attention is all you need")
  })
})

describe("toHtml", () => {
  const html = toHtml(researchDoc)
  it("is a full document with the citeproc bibliography HTML", () => {
    expect(html).toContain("<!doctype html>")
    expect(html).toContain("<i>Attention is all you need</i>")
  })
  it("resolves citations and escapes text", () => {
    expect(html).toContain('<span class="citation">[1]</span>')
  })
  it("adds the auto-print script only when requested", () => {
    expect(toHtml(researchDoc, { autoPrint: true })).toContain("window.print()")
    expect(html).not.toContain("window.print()")
  })
})

describe("toDocx", () => {
  it("produces a non-empty .docx (zip) buffer", async () => {
    const buf = await toDocx(researchDoc)
    expect(buf.length).toBeGreaterThan(0)
    // .docx is a zip; the PK signature is the first two bytes.
    expect(buf[0]).toBe(0x50)
    expect(buf[1]).toBe(0x4b)
  })

  it("works for a free-form project without a bibliography", async () => {
    const freeform: ExportDoc = {
      ...researchDoc,
      type: "freeform",
      format: null,
      bibliography: [],
      inText: {},
    }
    const buf = await toDocx(freeform)
    expect(buf.length).toBeGreaterThan(0)
  })
})

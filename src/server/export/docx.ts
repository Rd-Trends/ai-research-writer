import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  TableOfContents,
  TextRun,
} from "docx"
import { REFERENCE_FORMAT_LABELS } from "@/lib/csl"
import { citationText, type ExportDoc, type PmNode } from "./model"

/**
 * Render an export document to a .docx Buffer with the `docx` generator (PRD
 * §5.5 — "use a JS docx generator"). Research projects get a title page, a
 * Word table of contents (built from the section-title heading styles), and a
 * References page with the citeproc bibliography; free-form/structured get a
 * clean document. The promise we care about — a Word file a supervisor accepts
 * without reformatting citations — is met by resolving every in-text citation
 * and the bibliography through citeproc upstream in `buildExportDoc`.
 */
export async function toDocx(doc: ExportDoc): Promise<Buffer> {
  const isResearch = doc.type === "research"
  const children: (Paragraph | TableOfContents)[] = []

  if (isResearch) {
    children.push(...titlePage(doc))
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun("Contents")],
      })
    )
    children.push(
      new TableOfContents("Table of Contents", {
        hyperlink: true,
        headingStyleRange: "1-3",
      })
    )
    children.push(new Paragraph({ children: [new PageBreak()] }))
  } else {
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        children: [new TextRun(doc.title)],
      })
    )
  }

  for (const section of doc.sections) {
    if (section.title) {
      children.push(
        new Paragraph({
          heading: sectionHeading(section.depth),
          children: [new TextRun(section.title)],
        })
      )
    }
    if (section.content) {
      for (const block of section.content.content ?? []) {
        children.push(...blockToParagraphs(block, doc))
      }
    }
  }

  if (doc.bibliography.length > 0) {
    children.push(new Paragraph({ children: [new PageBreak()] }))
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun("References")],
      })
    )
    for (const entry of doc.bibliography) {
      children.push(
        new Paragraph({
          // Hanging indent — the standard bibliography layout.
          indent: { left: 720, hanging: 720 },
          spacing: { after: 120 },
          children: htmlToRuns(entry.html),
        })
      )
    }
  }

  const document = new Document({
    creator: "AI Research Writer",
    title: doc.title,
    sections: [{ children }],
  })
  return Packer.toBuffer(document)
}

function titlePage(doc: ExportDoc): Paragraph[] {
  const meta: string[] = [`${capitalize(doc.type)} project`]
  if (doc.format) meta.push(`${REFERENCE_FORMAT_LABELS[doc.format]} style`)
  meta.push(doc.generatedAt.toLocaleDateString())

  return [
    new Paragraph({ spacing: { before: 3000 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: doc.title, bold: true, size: 56 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 400 },
      children: [
        new TextRun({ text: meta.join("  ·  "), size: 24, color: "666666" }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ]
}

/** Map section nesting depth to a Word heading level (so the TOC nests). */
function sectionHeading(depth: number) {
  const levels = [
    HeadingLevel.HEADING_1,
    HeadingLevel.HEADING_2,
    HeadingLevel.HEADING_3,
    HeadingLevel.HEADING_4,
    HeadingLevel.HEADING_5,
  ]
  return levels[Math.min(depth, levels.length - 1)]
}

/** Convert one block-level ProseMirror node to one or more docx paragraphs. */
function blockToParagraphs(node: PmNode, doc: ExportDoc): Paragraph[] {
  switch (node.type) {
    case "paragraph":
      return [new Paragraph({ children: inlineRuns(node, doc) })]
    case "heading": {
      // Editor headings render as bold runs (not Word heading styles) so they
      // don't pollute the section-title-driven table of contents.
      const sizeByLevel: Record<number, number> = { 1: 32, 2: 28, 3: 26 }
      const level = Number(node.attrs?.level) || 3
      return [
        new Paragraph({
          spacing: { before: 240, after: 120 },
          children: inlineRuns(node, doc, {
            bold: true,
            size: sizeByLevel[level] ?? 24,
          }),
        }),
      ]
    }
    case "blockquote":
      return (node.content ?? []).map(
        (child) =>
          new Paragraph({
            indent: { left: 720 },
            border: {
              left: {
                style: BorderStyle.SINGLE,
                size: 12,
                space: 12,
                color: "CCCCCC",
              },
            },
            children: inlineRuns(child, doc, { italics: true }),
          })
      )
    case "bulletList":
      return (node.content ?? []).flatMap((item) =>
        listItemParagraphs(item, doc, { bullet: true })
      )
    case "orderedList":
      return (node.content ?? []).flatMap((item, i) =>
        listItemParagraphs(item, doc, { number: i + 1 })
      )
    case "codeBlock":
      return [
        new Paragraph({
          shading: { fill: "F3F4F6" },
          children: [
            new TextRun({
              text: plainText(node),
              font: "Courier New",
              size: 20,
            }),
          ],
        }),
      ]
    case "horizontalRule":
      return [
        new Paragraph({
          border: {
            bottom: {
              style: BorderStyle.SINGLE,
              size: 6,
              space: 8,
              color: "CCCCCC",
            },
          },
          children: [],
        }),
      ]
    default:
      return [new Paragraph({ children: inlineRuns(node, doc) })]
  }
}

/** A list item's first paragraph carries the marker; nested blocks follow. */
function listItemParagraphs(
  item: PmNode,
  doc: ExportDoc,
  marker: { bullet?: boolean; number?: number }
): Paragraph[] {
  const blocks = item.content ?? []
  return blocks.map((block, i) => {
    const runs = inlineRuns(block, doc)
    if (i === 0 && marker.number) {
      return new Paragraph({
        indent: { left: 360 },
        children: [new TextRun(`${marker.number}. `), ...runs],
      })
    }
    if (i === 0 && marker.bullet) {
      return new Paragraph({ bullet: { level: 0 }, children: runs })
    }
    return new Paragraph({ indent: { left: 360 }, children: runs })
  })
}

type RunStyle = { bold?: boolean; italics?: boolean; size?: number }

/** Convert a node's inline content to docx TextRuns / hyperlinks. */
function inlineRuns(
  node: PmNode,
  doc: ExportDoc,
  base: RunStyle = {}
): (TextRun | ExternalHyperlink)[] {
  const runs: (TextRun | ExternalHyperlink)[] = []
  for (const child of node.content ?? []) {
    if (child.type === "text") {
      const style = marksToStyle(child.marks, base)
      const run = new TextRun({ text: child.text ?? "", ...style })
      const href = linkHref(child.marks)
      runs.push(
        href ? new ExternalHyperlink({ link: href, children: [run] }) : run
      )
    } else if (child.type === "citation") {
      runs.push(new TextRun({ text: citationText(child, doc.inText), ...base }))
    } else if (child.type === "hardBreak") {
      runs.push(new TextRun({ break: 1 }))
    } else if (child.content) {
      runs.push(...inlineRuns(child, doc, base))
    }
  }
  return runs
}

function marksToStyle(marks: PmNode["marks"], base: RunStyle) {
  const style: {
    bold?: boolean
    italics?: boolean
    strike?: boolean
    underline?: Record<string, never>
    size?: number
    font?: string
  } = { ...base }
  for (const mark of marks ?? []) {
    if (mark.type === "bold") style.bold = true
    else if (mark.type === "italic") style.italics = true
    else if (mark.type === "strike") style.strike = true
    else if (mark.type === "underline") style.underline = {}
    else if (mark.type === "code") style.font = "Courier New"
  }
  return style
}

function linkHref(marks: PmNode["marks"]): string | null {
  const link = marks?.find((m) => m.type === "link")
  const href = link?.attrs?.href
  return typeof href === "string" ? href : null
}

/**
 * Turn citeproc's bibliography HTML into runs, honouring the only tags it emits
 * for emphasis (`<i>`, `<b>`) and dropping the rest. Entities are already
 * decoded upstream for the plain-text form, but the HTML keeps them — decode the
 * common ones here.
 */
function htmlToRuns(html: string): TextRun[] {
  const runs: TextRun[] = []
  const re = /<(\/?)(i|b|em|strong)>|([^<]+)/gi
  let italics = false
  let bold = false
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) {
    const [, closing, tag, text] = match
    if (tag) {
      const on = !closing
      if (tag === "i" || tag === "em") italics = on
      else bold = on
    } else if (text) {
      runs.push(new TextRun({ text: decodeEntities(text), italics, bold }))
    }
  }
  return runs.length ? runs : [new TextRun(decodeEntities(stripTags(html)))]
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "")
}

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

function plainText(node: PmNode): string {
  if (node.type === "text") return node.text ?? ""
  return (node.content ?? []).map(plainText).join("")
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

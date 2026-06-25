import { REFERENCE_FORMAT_LABELS } from "@/lib/csl"
import { citationText, type ExportDoc, type PmNode } from "./model"

/**
 * Render an export document to a self-contained, print-optimised HTML page
 * (PRD §5.5). This is the PDF path: rather than ship a headless-browser
 * dependency server-side, we serve a clean printable page and let the browser's
 * "Save as PDF" produce the file. With `autoPrint`, the page opens the print
 * dialog on load. Research projects get a title page, the formatted in-text
 * citations, and a References section in the project's CSL style.
 */
export function toHtml(
  doc: ExportDoc,
  opts: { autoPrint?: boolean } = {}
): string {
  const isResearch = doc.type === "research"
  const body: string[] = []

  if (isResearch) {
    const meta = [`${capitalize(doc.type)} project`]
    if (doc.format) meta.push(`${REFERENCE_FORMAT_LABELS[doc.format]} style`)
    meta.push(doc.generatedAt.toLocaleDateString())
    body.push(
      `<section class="title-page"><h1 class="doc-title">${esc(doc.title)}</h1>` +
        `<p class="doc-meta">${esc(meta.join("  ·  "))}</p></section>`
    )
  } else {
    body.push(`<h1 class="doc-title">${esc(doc.title)}</h1>`)
  }

  for (const section of doc.sections) {
    if (section.title) {
      const level = Math.min(2 + section.depth, 6)
      body.push(`<h${level}>${esc(section.title)}</h${level}>`)
    }
    if (section.content)
      body.push(renderNodes(section.content.content ?? [], doc))
  }

  if (doc.bibliography.length > 0) {
    body.push('<section class="references"><h2>References</h2>')
    for (const entry of doc.bibliography) {
      // citeproc HTML is trusted formatting (<i>, <b>, links) — not user input.
      body.push(`<p class="csl-entry">${entry.html}</p>`)
    }
    body.push("</section>")
  }

  const autoPrint = opts.autoPrint
    ? "<script>window.addEventListener('load',function(){setTimeout(function(){window.print()},300)})</script>"
    : ""

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(doc.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main class="document">
${body.join("\n")}
</main>
${autoPrint}
</body>
</html>`
}

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #f3f4f6; color: #111827;
  font-family: Georgia, 'Times New Roman', serif; line-height: 1.6; }
.document { max-width: 800px; margin: 0 auto; padding: 4rem 3.5rem;
  background: #fff; min-height: 100vh; }
.doc-title { font-size: 2rem; margin: 0 0 1.5rem; }
.title-page { min-height: 80vh; display: flex; flex-direction: column;
  justify-content: center; align-items: center; text-align: center; }
.title-page .doc-title { font-size: 2.6rem; }
.doc-meta { color: #6b7280; font-size: 0.95rem; }
h1, h2, h3, h4, h5, h6 { font-family: 'Helvetica Neue', Arial, sans-serif;
  line-height: 1.25; margin: 1.6rem 0 0.6rem; }
h2 { font-size: 1.5rem; } h3 { font-size: 1.25rem; } h4 { font-size: 1.1rem; }
p { margin: 0 0 0.9rem; }
blockquote { margin: 0 0 0.9rem; padding-left: 1rem; border-left: 3px solid #d1d5db;
  color: #4b5563; font-style: italic; }
ul, ol { margin: 0 0 0.9rem; padding-left: 1.5rem; }
pre { background: #f3f4f6; padding: 0.8rem 1rem; border-radius: 6px; overflow-x: auto;
  font-family: 'SF Mono', Menlo, monospace; font-size: 0.85rem; }
code { font-family: 'SF Mono', Menlo, monospace; font-size: 0.85em;
  background: #f3f4f6; padding: 0.1em 0.3em; border-radius: 4px; }
a { color: #1d4ed8; }
hr { border: none; border-top: 1px solid #d1d5db; margin: 1.5rem 0; }
.citation { white-space: nowrap; }
.references { margin-top: 2rem; }
.references .csl-entry { padding-left: 2rem; text-indent: -2rem; }
.references i { font-style: italic; }
@media print {
  body { background: #fff; }
  .document { max-width: none; padding: 0; }
  .title-page { page-break-after: always; min-height: 90vh; }
  .references { page-break-before: always; }
  h1, h2, h3, h4 { page-break-after: avoid; }
  p, blockquote { page-break-inside: avoid; }
}
`

/** Render an array of block-level nodes to HTML. */
function renderNodes(nodes: PmNode[], doc: ExportDoc): string {
  return nodes.map((n) => renderNode(n, doc)).join("")
}

function renderNode(node: PmNode, doc: ExportDoc): string {
  switch (node.type) {
    case "paragraph":
      return `<p>${renderInline(node, doc)}</p>`
    case "heading": {
      const level = Math.min(Number(node.attrs?.level) || 1, 6)
      return `<h${level}>${renderInline(node, doc)}</h${level}>`
    }
    case "blockquote":
      return `<blockquote>${renderNodes(node.content ?? [], doc)}</blockquote>`
    case "bulletList":
      return `<ul>${renderNodes(node.content ?? [], doc)}</ul>`
    case "orderedList":
      return `<ol>${renderNodes(node.content ?? [], doc)}</ol>`
    case "listItem":
      return `<li>${renderNodes(node.content ?? [], doc)}</li>`
    case "codeBlock":
      return `<pre><code>${esc(plainText(node))}</code></pre>`
    case "horizontalRule":
      return "<hr />"
    default:
      return node.content ? renderNodes(node.content, doc) : ""
  }
}

function renderInline(node: PmNode, doc: ExportDoc): string {
  let out = ""
  for (const child of node.content ?? []) {
    if (child.type === "text") {
      out += applyMarks(esc(child.text ?? ""), child.marks)
    } else if (child.type === "citation") {
      out += `<span class="citation">${esc(citationText(child, doc.inText))}</span>`
    } else if (child.type === "hardBreak") {
      out += "<br />"
    } else if (child.content) {
      out += renderInline(child, doc)
    }
  }
  return out
}

function applyMarks(text: string, marks: PmNode["marks"]): string {
  let out = text
  for (const mark of marks ?? []) {
    switch (mark.type) {
      case "bold":
        out = `<strong>${out}</strong>`
        break
      case "italic":
        out = `<em>${out}</em>`
        break
      case "strike":
        out = `<s>${out}</s>`
        break
      case "underline":
        out = `<u>${out}</u>`
        break
      case "code":
        out = `<code>${out}</code>`
        break
      case "highlight":
        out = `<mark>${out}</mark>`
        break
      case "superscript":
        out = `<sup>${out}</sup>`
        break
      case "subscript":
        out = `<sub>${out}</sub>`
        break
      case "link": {
        const href = mark.attrs?.href
        if (typeof href === "string") out = `<a href="${esc(href)}">${out}</a>`
        break
      }
      default:
        break
    }
  }
  return out
}

function plainText(node: PmNode): string {
  if (node.type === "text") return node.text ?? ""
  return (node.content ?? []).map(plainText).join("")
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

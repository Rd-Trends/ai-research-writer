import { citationText, type ExportDoc, type PmNode } from "./model"

/**
 * Render an export document to Markdown (PRD §5.5). TipTap/ProseMirror JSON is
 * walked block-by-block; in-text citations resolve to their citeproc-formatted
 * form (research) or their provisional label. Free-form/structured projects get
 * a clean document; research additionally gets a `## References` section with
 * the formatted bibliography.
 */
export function toMarkdown(doc: ExportDoc): string {
  const parts: string[] = [`# ${doc.title}`, ""]

  for (const section of doc.sections) {
    if (section.title) {
      // Section headings start at H2 and deepen with nesting (capped at H6).
      const level = Math.min(2 + section.depth, 6)
      parts.push(`${"#".repeat(level)} ${section.title}`, "")
    }
    const body = section.content ? renderBlocks(section.content, doc) : ""
    if (body.trim()) parts.push(body.trim(), "")
  }

  if (doc.bibliography.length > 0) {
    parts.push("## References", "")
    for (const entry of doc.bibliography) parts.push(entry.text, "")
  }

  return `${parts
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()}\n`
}

/** Render a node's block-level children to a Markdown string. */
function renderBlocks(node: PmNode, doc: ExportDoc): string {
  const blocks: string[] = []
  for (const child of node.content ?? []) {
    const rendered = renderBlock(child, doc)
    if (rendered !== null) blocks.push(rendered)
  }
  return blocks.join("\n\n")
}

function renderBlock(node: PmNode, doc: ExportDoc): string | null {
  switch (node.type) {
    case "heading": {
      const level = Math.min(Number(node.attrs?.level) || 1, 6)
      return `${"#".repeat(level)} ${renderInline(node, doc)}`
    }
    case "paragraph":
      return renderInline(node, doc)
    case "blockquote":
      return renderBlocks(node, doc)
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n")
    case "bulletList":
      return renderList(node, doc, () => "- ")
    case "orderedList":
      return renderList(node, doc, (i) => `${i + 1}. `)
    case "codeBlock": {
      const lang =
        typeof node.attrs?.language === "string" ? node.attrs.language : ""
      return `\`\`\`${lang}\n${plainText(node)}\n\`\`\``
    }
    case "horizontalRule":
      return "---"
    default:
      // Unknown block: fall back to its inline text so nothing is dropped.
      return renderInline(node, doc) || null
  }
}

function renderList(
  node: PmNode,
  doc: ExportDoc,
  marker: (index: number) => string
): string {
  const items = node.content ?? []
  return items
    .map((item, i) => {
      const inner = renderBlocks(item, doc)
      const prefix = marker(i)
      const indent = " ".repeat(prefix.length)
      // Indent continuation lines so nested blocks stay within the list item.
      return inner
        .split("\n")
        .map((line, li) => (li === 0 ? prefix + line : indent + line))
        .join("\n")
    })
    .join("\n")
}

/** Render inline content (text + marks + citation atoms) to Markdown. */
function renderInline(node: PmNode, doc: ExportDoc): string {
  let out = ""
  for (const child of node.content ?? []) {
    if (child.type === "text") {
      out += applyMarks(child.text ?? "", child.marks)
    } else if (child.type === "citation") {
      out += citationText(child, doc.inText)
    } else if (child.type === "hardBreak") {
      out += "  \n"
    } else if (child.content) {
      out += renderInline(child, doc)
    }
  }
  return out
}

function applyMarks(text: string, marks: PmNode["marks"]): string {
  if (!text || !marks?.length) return text
  let out = text
  for (const mark of marks) {
    switch (mark.type) {
      case "bold":
        out = `**${out}**`
        break
      case "italic":
        out = `*${out}*`
        break
      case "strike":
        out = `~~${out}~~`
        break
      case "code":
        out = `\`${out}\``
        break
      case "link": {
        const href = mark.attrs?.href
        if (typeof href === "string") out = `[${out}](${href})`
        break
      }
      default:
        break
    }
  }
  return out
}

/** Flatten a node to plain text (for code blocks, where marks don't apply). */
function plainText(node: PmNode): string {
  if (node.type === "text") return node.text ?? ""
  return (node.content ?? []).map(plainText).join("")
}

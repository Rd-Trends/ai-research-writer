import type { SectionContent } from "@/server/sections"

/**
 * Flatten a TipTap/ProseMirror document to plain text so the model can *read*
 * the current draft (the `readSection` tool). Block nodes become line breaks;
 * we don't try to round-trip formatting — the live editor owns the rich shape.
 */
export function sectionToText(content: SectionContent | null): string {
  if (!content) return ""
  const out: string[] = []
  walk(content, out)
  return out.join("").trim()
}

const BLOCK_NODES = new Set([
  "paragraph",
  "heading",
  "blockquote",
  "listItem",
  "bulletList",
  "orderedList",
  "codeBlock",
  "horizontalRule",
])

function walk(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return
  const n = node as {
    type?: string
    text?: string
    content?: unknown[]
    attrs?: { label?: string }
  }
  if (n.type === "text" && typeof n.text === "string") {
    out.push(n.text)
    return
  }
  // In-text citation atoms carry their display text as an attribute, not a text
  // child — surface the label so the agent sees existing citations in the draft.
  if (n.type === "citation") {
    out.push(n.attrs?.label ?? "")
    return
  }
  if (Array.isArray(n.content)) {
    for (const child of n.content) walk(child, out)
  }
  // Close block-level nodes with a newline so paragraphs stay separated.
  if (n.type && BLOCK_NODES.has(n.type)) out.push("\n")
}

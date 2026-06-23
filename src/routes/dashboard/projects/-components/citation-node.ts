import { mergeAttributes, Node } from "@tiptap/core"

/**
 * In-text citation node (PRD §5.4). An inline atom bound to a reference by
 * `referenceId` — the load-bearing link. `label` is a provisional author-year
 * display only; at export (M5) every citation is re-resolved through citeproc in
 * the project's style, so numeric styles (IEEE/Vancouver) get document-order
 * numbering. The node serialises into the section's ProseMirror JSON, so the
 * link survives reload and is available to the export pass.
 */

export type CitationAttrs = {
  referenceId: string | null
  citationKey: string | null
  label: string | null
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    citation: {
      /** Insert an in-text citation bound to a reference at the cursor. */
      insertCitation: (attrs: CitationAttrs) => ReturnType
    }
  }
}

export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      referenceId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-reference-id"),
        renderHTML: (attrs: CitationAttrs) =>
          attrs.referenceId
            ? { "data-reference-id": attrs.referenceId }
            : {},
      },
      citationKey: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-citation-key"),
        renderHTML: (attrs: CitationAttrs) =>
          attrs.citationKey
            ? { "data-citation-key": attrs.citationKey }
            : {},
      },
      label: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          el.getAttribute("data-label") ?? el.textContent,
        renderHTML: (attrs: CitationAttrs) =>
          attrs.label ? { "data-label": attrs.label } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: "span[data-reference-id]" }]
  },

  renderHTML({ HTMLAttributes, node }) {
    const label = (node.attrs as CitationAttrs).label ?? "citation"
    return [
      "span",
      mergeAttributes(HTMLAttributes, { class: "citation", title: label }),
      label,
    ]
  },

  renderText({ node }) {
    return (node.attrs as CitationAttrs).label ?? ""
  },

  addCommands() {
    return {
      insertCitation:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    }
  },
})

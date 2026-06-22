import { Extension, Mark, mergeAttributes, type Range } from "@tiptap/core"
import type { Editor } from "@tiptap/react"
import type { EditDocumentOp } from "@/lib/chat-types"

/**
 * AI suggestions (tracked changes) for the writing surface.
 *
 * Instead of mutating the document in place, assistant `editDocument` ops are
 * applied as *suggestions* the author can review: inserted text is wrapped in an
 * `aiInsertion` mark (rendered green/underlined) and removed text is wrapped in
 * an `aiDeletion` mark (rendered struck-through) — the text stays in the doc
 * until the user accepts or rejects it. Every insertion/deletion belonging to
 * one assistant edit shares a `changeId` so it can be resolved as a unit, and
 * carries the originating `op` so the review UI can label it.
 *
 * Resolution semantics:
 *  - accept → keep insertions (strip the mark), delete deletions.
 *  - reject → delete insertions, keep deletions (strip the mark).
 *
 * The marks serialize into the saved ProseMirror JSON, so pending suggestions
 * survive a reload until they're resolved.
 */

export const AI_INSERTION_MARK = "aiInsertion"
export const AI_DELETION_MARK = "aiDeletion"

type SuggestionAttrs = {
  changeId: string | null
  op: EditDocumentOp | null
}

/** A pending assistant change, aggregated from the marks in the document. */
export type PendingChange = {
  changeId: string
  op: EditDocumentOp | null
  /** Text the assistant wants to add. */
  insertedText: string
  /** Text the assistant wants to remove. */
  deletedText: string
  /** Document position of the change, for ordering and "jump to". */
  from: number
}

function suggestionAttributes(dataOp: string) {
  return {
    changeId: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) => el.getAttribute("data-change-id"),
      renderHTML: (attrs: SuggestionAttrs) =>
        attrs.changeId ? { "data-change-id": attrs.changeId } : {},
    },
    op: {
      default: null as EditDocumentOp | null,
      parseHTML: (el: HTMLElement) =>
        el.getAttribute(dataOp) as EditDocumentOp | null,
      renderHTML: (attrs: SuggestionAttrs) =>
        attrs.op ? { [dataOp]: attrs.op } : {},
    },
  }
}

const AiInsertion = Mark.create({
  name: AI_INSERTION_MARK,
  // Don't bleed onto text typed at the edges of the suggestion.
  inclusive: false,
  excludes: "",
  addAttributes() {
    return suggestionAttributes("data-op")
  },
  parseHTML() {
    return [{ tag: "ins[data-change-id]" }]
  },
  renderHTML({ HTMLAttributes }) {
    return ["ins", mergeAttributes(HTMLAttributes, { class: "ai-ins" }), 0]
  },
})

const AiDeletion = Mark.create({
  name: AI_DELETION_MARK,
  inclusive: false,
  excludes: "",
  addAttributes() {
    return suggestionAttributes("data-op")
  },
  parseHTML() {
    return [{ tag: "del[data-change-id]" }]
  },
  renderHTML({ HTMLAttributes }) {
    return ["del", mergeAttributes(HTMLAttributes, { class: "ai-del" }), 0]
  },
})

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    aiSuggestions: {
      /** Mark a range as an assistant insertion (text kept on accept). */
      markAiInsertion: (
        range: Range,
        changeId: string,
        op: EditDocumentOp
      ) => ReturnType
      /** Mark a range as an assistant deletion (text removed on accept). */
      markAiDeletion: (
        range: Range,
        changeId: string,
        op: EditDocumentOp
      ) => ReturnType
      /** Accept one change: keep its insertions, drop its deletions. */
      acceptAiChange: (changeId: string) => ReturnType
      /** Reject one change: drop its insertions, keep its deletions. */
      rejectAiChange: (changeId: string) => ReturnType
      /** Accept every pending change in the document. */
      acceptAllAiChanges: () => ReturnType
      /** Reject every pending change in the document. */
      rejectAllAiChanges: () => ReturnType
    }
  }
}

/** Per-text-node ranges carrying one of the suggestion marks. */
type MarkHit = {
  from: number
  to: number
  mark: typeof AI_INSERTION_MARK | typeof AI_DELETION_MARK
}

function collectHits(
  doc: import("@tiptap/pm/model").Node,
  match: (changeId: string | null) => boolean
): MarkHit[] {
  const hits: MarkHit[] = []
  doc.descendants((node, pos) => {
    if (!node.isText) return
    for (const m of node.marks) {
      if (m.type.name !== AI_INSERTION_MARK && m.type.name !== AI_DELETION_MARK)
        continue
      if (!match((m.attrs as SuggestionAttrs).changeId)) continue
      hits.push({
        from: pos,
        to: pos + node.nodeSize,
        mark: m.type.name as MarkHit["mark"],
      })
    }
  })
  return hits
}

export const AiSuggestions = Extension.create({
  name: "aiSuggestions",

  addExtensions() {
    return [AiInsertion, AiDeletion]
  },

  addCommands() {
    return {
      markAiInsertion:
        (range, changeId, op) =>
        ({ tr, state, dispatch }) => {
          if (range.to <= range.from) return false
          if (dispatch) {
            tr.addMark(
              range.from,
              range.to,
              state.schema.marks[AI_INSERTION_MARK].create({ changeId, op })
            )
          }
          return true
        },

      markAiDeletion:
        (range, changeId, op) =>
        ({ tr, state, dispatch }) => {
          if (range.to <= range.from) return false
          if (dispatch) {
            tr.addMark(
              range.from,
              range.to,
              state.schema.marks[AI_DELETION_MARK].create({ changeId, op })
            )
          }
          return true
        },

      acceptAiChange: (changeId) => resolveChange(changeId, "accept"),
      rejectAiChange: (changeId) => resolveChange(changeId, "reject"),
      acceptAllAiChanges: () => resolveChange(null, "accept"),
      rejectAllAiChanges: () => resolveChange(null, "reject"),
    }
  },
})

/**
 * Build the command that resolves changes. `changeId === null` resolves every
 * pending change. On accept we keep insertions (strip the mark) and delete
 * deletions; on reject we do the opposite. Deletions are removed right-to-left
 * (with position mapping) so earlier offsets stay valid.
 */
function resolveChange(changeId: string | null, mode: "accept" | "reject") {
  return ({
    tr,
    state,
    dispatch,
  }: {
    tr: import("@tiptap/pm/state").Transaction
    state: import("@tiptap/pm/state").EditorState
    dispatch?: (tr: import("@tiptap/pm/state").Transaction) => void
  }): boolean => {
    const match = (id: string | null) =>
      changeId === null ? true : id === changeId
    const hits = collectHits(state.doc, match)
    if (hits.length === 0) return false
    if (!dispatch) return true

    const insType = state.schema.marks[AI_INSERTION_MARK]
    const delType = state.schema.marks[AI_DELETION_MARK]
    // On accept: keep insertions, delete deletions. On reject: the reverse.
    const keepMark = mode === "accept" ? insType : delType
    const dropMark = mode === "accept" ? delType : insType

    // Strip the surviving mark first — mark steps don't shift positions.
    for (const hit of hits) {
      if (
        (keepMark === insType && hit.mark === AI_INSERTION_MARK) ||
        (keepMark === delType && hit.mark === AI_DELETION_MARK)
      ) {
        tr.removeMark(hit.from, hit.to, keepMark)
      }
    }
    // Then delete the rejected ranges, right-to-left, mapping through prior steps.
    const toDelete = hits.filter(
      (hit) =>
        (dropMark === insType && hit.mark === AI_INSERTION_MARK) ||
        (dropMark === delType && hit.mark === AI_DELETION_MARK)
    )
    toDelete.sort((a, b) => b.from - a.from)
    for (const hit of toDelete) {
      tr.delete(tr.mapping.map(hit.from), tr.mapping.map(hit.to))
    }
    dispatch(tr)
    return true
  }
}

/**
 * Aggregate the suggestion marks in the editor into a reviewable list, one entry
 * per `changeId`, ordered by document position.
 */
export function collectPendingChanges(editor: Editor | null): PendingChange[] {
  if (!editor) return []
  const byChange = new Map<string, PendingChange>()
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return
    for (const m of node.marks) {
      const isIns = m.type.name === AI_INSERTION_MARK
      const isDel = m.type.name === AI_DELETION_MARK
      if (!isIns && !isDel) continue
      const attrs = m.attrs as SuggestionAttrs
      if (!attrs.changeId) continue
      const entry =
        byChange.get(attrs.changeId) ??
        ({
          changeId: attrs.changeId,
          op: attrs.op,
          insertedText: "",
          deletedText: "",
          from: pos,
        } satisfies PendingChange)
      if (isIns) entry.insertedText += node.text
      else entry.deletedText += node.text
      entry.from = Math.min(entry.from, pos)
      byChange.set(attrs.changeId, entry)
    }
  })
  return [...byChange.values()].sort((a, b) => a.from - b.from)
}

/** True when the document currently has any unresolved assistant suggestion. */
export function hasPendingChanges(editor: Editor | null): boolean {
  if (!editor) return false
  let found = false
  editor.state.doc.descendants((node) => {
    if (found || !node.isText) return false
    for (const m of node.marks) {
      if (
        m.type.name === AI_INSERTION_MARK ||
        m.type.name === AI_DELETION_MARK
      ) {
        found = true
        return false
      }
    }
    return undefined
  })
  return found
}

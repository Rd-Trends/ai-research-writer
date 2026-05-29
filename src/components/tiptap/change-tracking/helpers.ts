import type { Editor } from "@tiptap/core"
import type { Node as PMNode } from "@tiptap/pm/model"

export interface Change {
  from: number
  to: number
  oldText: string
  newText: string
}

export interface ChangeItem {
  oldText: string
  newText: string
}

export function findAllChanges(editor: Editor): Change[] {
  const raw: Change[] = []

  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.marks.length > 0) {
      node.marks.forEach((mark) => {
        if (mark.type.name === "inlineChange") {
          raw.push({
            from: pos,
            to: pos + node.nodeSize,
            oldText: mark.attrs.oldText,
            newText: mark.attrs.newText,
          })
        }
      })
    }
  })

  raw.sort((a, b) => a.from - b.from)

  // Merge adjacent text-node spans that belong to the same logical change.
  // This happens when a mark is applied across text nodes with different
  // inline marks (e.g. "go" inside a bold run inside a sentence).
  const merged: Change[] = []
  for (const change of raw) {
    const last = merged[merged.length - 1]
    if (
      last &&
      last.to === change.from &&
      last.oldText === change.oldText &&
      last.newText === change.newText
    ) {
      last.to = change.to
    } else {
      merged.push({ ...change })
    }
  }

  return merged
}

/**
 * Accept a single change: replace the original text with the AI suggestion
 * and navigate the cursor to the next pending change.
 */
export function acceptChange(editor: Editor, change: Change) {
  const { from, to } = change

  // Compute navigation target BEFORE the transaction (positions are still valid)
  const allChanges = findAllChanges(editor)
  const currentIndex = allChanges.findIndex(
    (c) => c.from === from && c.to === to
  )
  let nextChangePos = to

  if (currentIndex !== -1 && allChanges.length > 1) {
    if (currentIndex + 1 < allChanges.length) {
      nextChangePos = allChanges[currentIndex + 1].from
    } else if (currentIndex - 1 >= 0) {
      nextChangePos = allChanges[0].from
    }
  }

  // Adjust for the text-length delta introduced by this acceptance
  const lengthDelta = change.newText.length - change.oldText.length
  if (nextChangePos > to) {
    nextChangePos += lengthDelta
  }

  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      if (change.newText) {
        tr.replaceWith(from, to, state.schema.text(change.newText))
      } else {
        tr.delete(from, to)
      }
      return true
    })
    .setTextSelection(nextChangePos)
    .scrollIntoView()
    .run()
}

/**
 * Reject a single change: remove the inlineChange mark without touching
 * the document text, preserving any co-existing marks (bold, italic, etc.).
 */
export function rejectChange(editor: Editor, change: Change) {
  const { from, to } = change

  // Compute navigation target BEFORE the transaction
  const allChanges = findAllChanges(editor)
  const currentIndex = allChanges.findIndex(
    (c) => c.from === from && c.to === to
  )
  let nextChangePos = to

  if (currentIndex !== -1 && allChanges.length > 1) {
    if (currentIndex + 1 < allChanges.length) {
      nextChangePos = allChanges[currentIndex + 1].from
    } else if (currentIndex - 1 >= 0) {
      nextChangePos = allChanges[0].from
    }
  }

  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      // Use removeMark so co-existing marks (bold, italic) are preserved
      tr.removeMark(from, to, state.schema.marks.inlineChange)
      return true
    })
    .setTextSelection(nextChangePos)
    .scrollIntoView()
    .run()
}

export function acceptAllChanges(editor: Editor) {
  const changes = findAllChanges(editor)
  if (changes.length === 0) return

  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      for (const change of changes) {
        const from = tr.mapping.map(change.from)
        const to = tr.mapping.map(change.to)

        if (change.newText) {
          tr.replaceWith(from, to, state.schema.text(change.newText))
        } else {
          tr.delete(from, to)
        }
      }
      return true
    })
    .run()
}

export function rejectAllChanges(editor: Editor) {
  const changes = findAllChanges(editor)
  if (changes.length === 0) return

  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      // removeMark is position-stable (no text is changed), so no mapping needed.
      for (const change of changes) {
        tr.removeMark(change.from, change.to, state.schema.marks.inlineChange)
      }
      return true
    })
    .run()
}

/**
 * Given a list of {oldText, newText} pairs returned by the AI, find each
 * occurrence of oldText in the document and annotate it with an inlineChange
 * mark. The document text is left unchanged; users accept/reject via the toolbar.
 *
 * @param scopeRange  Optional range to limit the search (e.g. a selection).
 */
export function applyTrackedChanges(
  editor: Editor,
  changes: ChangeItem[],
  scopeRange?: { from: number; to: number }
): boolean {
  if (!changes.length) return false

  const markType = editor.state.schema.marks.inlineChange
  if (!markType) return false

  let appliedCount = 0

  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      for (const { oldText, newText } of changes) {
        // Skip no-ops and pure insertions (no anchor text to mark)
        if (!oldText || oldText === newText) continue

        const pos = findTextPosition(tr.doc, oldText, scopeRange)
        if (!pos) continue

        tr.addMark(pos.from, pos.to, markType.create({ oldText, newText }))
        appliedCount++
      }

      return appliedCount > 0
    })
    .run()

  return appliedCount > 0
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Find the first occurrence of `searchText` in `doc`, searching within each
 * block node (paragraph, heading, etc.) independently so that matches never
 * span across block boundaries.
 *
 * Within a block all text nodes are concatenated into a virtual string with
 * a \x00 sentinel placed between non-text inline nodes (e.g. hardBreak).
 * This correctly handles phrases that span multiple text nodes that differ
 * only in their inline marks (bold, italic, etc.).
 *
 * @param scopeRange  Optional range to constrain the search (e.g. a selection).
 */
function findTextPosition(
  doc: PMNode,
  searchText: string,
  scopeRange?: { from: number; to: number }
): { from: number; to: number } | null {
  let result: { from: number; to: number } | null = null

  doc.descendants((node, pos) => {
    if (result) return false

    // Only search inside block nodes that hold inline content directly
    // (paragraph, heading, etc.). This prevents cross-block false positives.
    if (!node.isBlock || !node.inlineContent) return

    // Skip blocks that are completely outside the requested scope.
    if (
      scopeRange &&
      (pos + node.nodeSize <= scopeRange.from || pos >= scopeRange.to)
    )
      return

    // Build a virtual text string for this block together with a map from
    // each character index back to its absolute document position.
    let virtualText = ""
    const posMap: number[] = []

    node.forEach((child, offset) => {
      // Non-text inline nodes (hardBreak, etc.) act as search barriers so
      // that we never match a phrase that straddles e.g. a line break.
      if (!child.isText || !child.text) {
        posMap.push(-1)
        virtualText += "\x00"
        return
      }

      // pos + 1 : skip the block node's own opening token
      const childAbsPos = pos + 1 + offset

      for (let i = 0; i < child.text.length; i++) {
        const charPos = childAbsPos + i
        // Exclude characters outside the requested scope.
        if (
          scopeRange &&
          (charPos < scopeRange.from || charPos >= scopeRange.to)
        ) {
          posMap.push(-1)
          virtualText += "\x00"
          continue
        }
        posMap.push(charPos)
        virtualText += child.text[i]
      }
    })

    if (!virtualText) return

    const idx = virtualText.indexOf(searchText)
    if (idx === -1) return

    const endIdx = idx + searchText.length - 1
    if (endIdx >= posMap.length) return

    // Make sure the match doesn't include any sentinel positions.
    const matchFrom = posMap[idx]
    const matchTo = posMap[endIdx]
    if (matchFrom === -1 || matchTo === -1) return

    result = { from: matchFrom, to: matchTo + 1 }
  })

  return result
}

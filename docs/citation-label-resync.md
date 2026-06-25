# Citation label resync — implementation guide

## Problem

Citation nodes in the editor store a `label` attr (e.g. `"Smith, 2020"`) that is
computed once at insert time via `provisionalInTextLabel(csl)`
(`src/server/references-repo.ts:53`) and never updated again.

The References panel and export both resolve labels correctly through citeproc
at render time (`bib.inText`, `src/server/citation/engine.ts:79-94`), so they
always match the project's current `referenceFormat`. The editor does not — if
a project's format changes after citations have been inserted, the editor
keeps showing the stale label while the panel/export show the correct one.

This doc scopes the cheap fix: make the editor's stored labels match
`bib.inText` after a format change. It does **not** fix numeric-style
ordering correctness (IEEE/Vancouver numbering by true document order) — see
[Backlog](#backlog) below.

## Scope

1. **Format-change mutation + control** (doesn't exist yet)
   - `referenceFormat` currently only gets set once, in
     `new-project-dialog.tsx`, at project creation.
   - Add an `updateProject` server mutation (mirror `deleteProject`,
     `src/server/projects.ts:83-94`) that accepts `referenceFormat` and
     persists it.
   - Add a settings control (e.g. in `$projectId.tsx` near the existing
     format badge, `$projectId.tsx:82-86`) to change it post-creation.

2. **Server-side resync pass**
   - After the format mutation succeeds, fetch the new `bib.inText` map via
     `renderProjectBibliography()` (`references-repo.ts:149-166`).
   - Walk every section's stored ProseMirror JSON
     (`sections.content`, `src/db/schema/app.ts:139-150`), find citation
     nodes (`type === "citation"`), and patch `attrs.label` from
     `bib.inText[attrs.referenceId]`.
   - Persist via the existing `updateSection` mutation
     (`src/server/sections.ts:160-180`) — no new node types or doc
     restructuring, just an attr rewrite.

3. **Live-editor patch for the open section**
   - If a section is currently mounted in the editor, the server-side
     rewrite above won't be reflected until it reloads.
   - Use `editor-bridge.tsx` (`editorRef`, `useEditorBridge()`,
     `editor-bridge.tsx:20-46`) to dispatch a transaction against the live
     editor that relabels citation nodes in place — same pattern as
     `insertCitationIntoEditor()` (`editor-bridge.tsx:128-134`), but
     iterating existing nodes instead of inserting one.
   - Mark the transaction so it doesn't pollute undo history
     (`addToHistory: false`) and doesn't trigger a spurious autosave if
     content is otherwise unchanged.

4. **Trigger**
   - Run the resync automatically right after the format mutation commits.
     No manual "resync" button needed — it's cheap (one bibliography query +
     one pass over sections).

## Out of scope (this pass)

- citeproc stays server-only; no client-side citeproc calls.
- No change to how numeric styles are numbered — see Backlog.

## Backlog

- **Numeric-style ordering correctness (IEEE/Vancouver).** citeproc numbers
  citations by order of first appearance in the document. Today,
  `engine.ts` numbers references by whatever order
  `getProjectReferences` returns (creation order), not true reading order
  across sections. Fixing this requires scanning actual ProseMirror content
  across all sections to determine real citation order before calling
  citeproc — a bigger change to the citation engine's contract, deferred
  until the resync above ships.

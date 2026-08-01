# Launch Readiness — AI Research Writer

_Last reviewed: 2026-07-12 · Branch: `dev`_

A candid review of what's built and a sequenced, actionable plan to get to a public launch. The **engine is strong**; the gaps are almost entirely in the **shell around it** — mobile, entry pages, account plumbing, and touch UX.

---

## 1. What we've built (and it's solid)

The core product — the hard part — is done and typechecks clean (`npm run typecheck` passes).

| Milestone | State | Notes |
|-----------|-------|-------|
| **M0/M1 — Ingestion** | ✅ | pgvector, pg-boss worker, storage drivers, embeddings |
| **M2 — Grounded chat** | ✅ | hybrid RRF retrieval, cited passages, grounding modes |
| **M3 — Writing surface** | ✅ | TipTap editor, section tree, client-applied `editDocument`, tracked AI suggestions (accept/reject), draft/edit/proofread modes |
| **M4 — References** | ✅ | citeproc-js, CSL-JSON, citation nodes, bibliography |
| **M5 — Export** | ✅ | DOCX / PDF (print) / Markdown with resolved citations |
| **M6 — Guardrails/evals** | ⛔ | Not started (faithfulness, rerank, evals) |

**Genuinely good:**
- The **document workspace** (`workspace-document.tsx`) already has a real responsive strategy — rails overlay the editor below `lg`, with a backdrop. This is the reference pattern.
- The **sidebar** correctly swaps to a mobile `Sheet` (`sidebar.tsx`) — the one place mobile is handled properly.
- **Auth pages** (`(auth)/*`) are fully responsive (`max-w-sm`, centered).
- Editor styles use `rem`/`em`, no fixed widths — the writing surface itself scales fine.
- Clean architecture: server-only repos, db-free model/render split, RPC serialization handled.

---

## 2. Launch blockers 🚨

These make the app broken or embarrassing for a real user. Nothing ships until these are done.

### 2.1 No way to sign out
`signOut` is imported in `src/lib/auth-client.ts` but **wired to nothing**. The user row in `dashboard-shell.tsx:197` is a static `<div>`. A logged-in user is trapped.
→ **Fix:** make the user row a dropdown (account name/email, Sign out, Theme toggle, Settings link).

### 2.2 The root page `/` is still the starter scaffold
`src/routes/index.tsx` renders _"Project ready! You may now add components."_ An unauthenticated visitor to the domain sees a dev placeholder.
→ **Fix:** either a real landing/marketing page, or redirect `/` → `/dashboard` (which redirects to `/login`). Minimum viable: redirect via `beforeLoad` + `throw redirect(...)`, real landing later. (See the `router-core/auth-and-guards` Intent skill for the redirect pattern.)

### 2.3 Placeholder metadata & 404
`__root.tsx` `<title>` is _"TanStack Start Starter"_; the `notFoundComponent` is an unstyled `<h1>404</h1>`. No favicon/OG tags.
→ **Fix:** real title/description/OG meta, favicon, and a branded 404 that matches the app.

### 2.4 No route error boundaries
No `errorComponent` on any route. A failed loader (dead DB, expired session mid-load, citeproc throw) crashes to the framework default.
→ **Fix:** add `errorComponent` to `dashboard/route.tsx` and `$projectId.tsx` with a retry affordance. **Important:** the retry button must call `router.invalidate()` (not the boundary's `reset()` alone) — `reset()` clears the boundary but does **not** re-run the loader that failed. Per the Intent guidance, prefer graceful in-loader handling over throwing where you can.

### 2.5 Classic `Workspace` layout is unusable on a phone
`$projectId.tsx:195-264` — three **horizontal** `react-resizable-panels` with hardcoded orientation and no breakpoint fallback. On a 375px screen the editor's 30% min ≈ 100px and the dock's 20% min ≈ 75px; the 1px drag divider is untouchable. Worse: the layout choice is **persisted in `localStorage`** (`LAYOUT_KEY`), so a user who ever toggles to classic is stuck in a broken view on mobile with no escape.
→ **Fix:** force the **document layout** on `< lg` regardless of the saved preference (gate the toggle behind a media query via `useIsMobile`), OR make the classic group stack vertically on mobile. Simplest: hide the layout toggle and pin document layout below `lg`.

### 2.6 PageHeader overflows/clips on the project page
`page-header.tsx:21` is a fixed `h-12` single row. On `$projectId.tsx` it packs sidebar trigger + back + truncating title + **3 badges** + layout toggle + export menu. The `meta` badges use `flex-wrap`, but the parent is fixed-height so wrapped badges are **clipped**, and `actions` (`ml-auto shrink-0`) forces them to wrap early. Broken below ~768px.
→ **Fix:** hide `meta` badges below `sm` (move them into the status bar / an info popover), let the header height be auto, or keep actions in an overflow menu on mobile.

---

## 3. Touch/UX blockers (hover-only = invisible on mobile) ⚠️

Touch devices have no hover. These controls **silently do not exist** on a phone or tablet:

- **Section tree row actions** (`section-tree.tsx:172`) — add subsection, move up/down, delete are `opacity-0 group-hover:opacity-100`. On touch you cannot restructure a document at all. Buttons are also `size-6` (24px, below the 44px target).
- **Project card delete** (`index.tsx:129`) — `opacity-0 group-hover:opacity-100`. Cannot delete a project on touch.

→ **Fix pattern:** replace hover-reveal with an always-visible "⋯" menu (`DropdownMenu`) per row/card, or show actions permanently on touch (`useIsMobile`). Bump tap targets to ≥40px on mobile.

---

## 4. Placeholder content to replace before launch

These are visibly fake and undermine trust:

- **Dashboard overview** (`dashboard/index.tsx`) — hardcoded `"0"` metrics, a static "Research pipeline" explainer, "Automation state: Ready". Make it real (actual project/source counts, recent projects, a "New project" CTA) or trim it to a lean, honest landing.
- **Sidebar dead links** (`dashboard-shell.tsx`) — "Research Briefs", "Sources", "Settings", "Get Help", "Search" all point to `/dashboard` and are dimmed "Coming soon". Remove the ones that won't ship; wire Settings + Search if they will.

---

## 5. Should-fix (UX quality, not strictly blocking)

- **Editor toolbar** (`document-editor.tsx:406`) — ~25 buttons at `size-7` (28px). `flex-wrap` avoids overflow but eats 3–4 rows on a phone. Add a mobile overflow ("More formatting") menu; keep only bold/italic/list/heading/undo inline on small screens. `setLink` via `window.prompt` should become a small popover.
- **Responsive breakpoint not re-evaluated** (`workspace-document.tsx:58`) — the auto-close-rails matchMedia check runs once on mount (`[]`). Rotating a tablet won't re-close. Subscribe to the media query instead.
- **`useIsMobile` is used in exactly one place** (the sidebar). Leverage it for the toolbar and the layout gate above rather than ad-hoc `window.matchMedia`.
- **Tiny text** — `text-[0.7rem]` status bars and user email are borderline unreadable on mobile; bump to `text-xs`.
- **Chat error has no retry** — the generic chat error ("Something went wrong… Try again.") is text only; add a button that re-sends the last message.
- **Section-tree indentation** (`section-tree.tsx:163`) — `depth*12+4` px can crowd titles in the narrow (14%) panel or overlay drawer.

---

## 6. Non-UI launch checklist (verify, don't assume)

- [ ] **Product guardrails (M6)** — decide if faithfulness/rerank is launch-gating or fast-follow. Grounded-answer quality is the core promise; at minimum add an eval smoke test.
- [ ] **Env & secrets** — production DB (pgvector), object storage, OpenAI key, auth secrets documented and set. A `.env.example` if missing.
- [ ] **Worker deployment** — the pg-boss worker (`npm run worker`) must run as a separate process in prod; ingestion silently stalls without it. Document/health-check it.
- [ ] **Auth completeness** — password reset flow tested end-to-end; email sending configured (verification/reset emails actually deliver).
- [ ] **File upload limits** — max size, allowed types, and a friendly error on rejection.
- [ ] **Rate limiting / cost controls** on the chat + ingestion endpoints (LLM spend).
- [ ] **Error monitoring** (Sentry or similar) + structured server logs.
- [ ] **Security review** — run `/security-review` on the branch; confirm ownership assertions on every server fn (memory says these exist — verify no gaps), and that the export/download route can't leak other users' docs.
- [ ] **Legal** — Terms, Privacy Policy, and a data-handling note (users upload their own source documents).
- [ ] **Analytics** — basic product analytics for launch signal.
- [ ] **Build** — confirm `npm run build` is green in a clean checkout (memory notes it was; re-verify).

---

## 7. Sequenced plan

### Phase 0 — Ship-stoppers (do first, ~1–2 days)
1. Wire **sign-out** (user dropdown in sidebar). §2.1
2. **Root `/`** → redirect to `/dashboard` (landing page can follow). §2.2
3. Real **`<title>` / meta / favicon** + branded **404**. §2.3
4. **Route `errorComponent`s** on dashboard + project, retry via `router.invalidate()`. §2.4

### Phase 1 — Make it work on a phone (~2–4 days)
5. **Pin document layout below `lg`**; hide/guard the classic toggle. §2.5
6. **Responsive PageHeader** — collapse badges/actions on mobile. §2.6
7. **Replace hover-only actions** with always-visible menus (section tree, project cards); bump tap targets. §3
8. **Editor toolbar** mobile overflow menu. §5
9. Re-test the whole project flow at 375px, 768px, 1024px.

### Phase 2 — Replace placeholders (~1–2 days)
10. Real (or trimmed) **dashboard overview**. §4
11. **Prune/wire sidebar nav**; add a real **Settings** page (account, theme, sign-out) or remove the link. §4

### Phase 3 — Production hardening (~2–4 days, parallelizable)
12. Non-UI checklist §6: env, worker, monitoring, rate limits, security review, legal.
13. **M6 decision** — guardrails now vs. fast-follow.

### Phase 4 — Nice-to-have polish
14. Chat retry button, tiny-text bumps, matchMedia subscription, indentation tuning. §5

**Rough estimate to a defensible public launch: ~1.5–2 weeks** of focused work (Phases 0–3), with M6 as the main scope decision.

---

## 8. The one-sentence summary

The product's hard core — grounded chat, a real editor with tracked AI edits, citations, and export — is **built and working**; what's missing is the **launch shell**: sign-out, a real front door, mobile layouts, touch-reachable controls, and production hardening. None of it is deep; it's a focused ~2-week sweep, not a rebuild.

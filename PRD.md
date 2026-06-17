# PRD — AI Research Writer

**Status:** Draft v1
**Owner:** Daniel
**Stack:** TanStack Start (React) · TanStack Query (React Query) · Vercel AI SDK v6 · AI Elements · shadcn/ui · Tailwind · Postgres + pgvector · Drizzle · TipTap

---

## 1. Summary

A writing workspace where a user adds **sources** (PDFs, DOCX, URLs) to a project, then works with an AI assistant that is **grounded in those sources** to answer questions, brainstorm, proofread, edit, and draft content. Projects come in three shapes — free-form, structured (chapters/sections), and research (structured + a citation style) — and finished work exports correctly for the chosen shape, including formatted in-text citations and a bibliography for research projects.

The core product promise is **grounded, citation-backed writing**: the assistant answers from the user's own sources and cites what it uses, instead of generating from its parametric memory.

## 2. Goals and non-goals

**Goals**
- Let users assemble a per-project corpus from PDF / DOCX / URL sources.
- Provide a chat assistant whose answers are grounded in that corpus, with inline citations and the ability to refuse when the corpus doesn't support an answer.
- Support three project types with the right authoring + export behavior for each.
- For research projects, manage references in a real bibliographic format and export correct in-text citations + bibliography in the selected style (APA, MLA, Chicago, IEEE, Harvard, Vancouver).
- Provide AI writing actions on the document itself: brainstorm, proofread, edit, draft.

**Non-goals (v1)**
- True "zero hallucination" as an absolute guarantee — we target *grounded generation with enforced citations and an optional faithfulness check*, and communicate that honestly in the UI.
- Real-time multi-user collaboration / co-editing.
- A general-purpose web research agent. Web search, if added, is a clearly separated, opt-in mode — not part of the grounded-from-your-sources path.
- Mobile-native app.

## 3. Personas

- **Undergraduate / postgraduate student** writing a structured project, thesis, or dissertation with a required reference format. Cares about correctness, citations, and clean export to Word.
- **Researcher / academic** synthesising a reading pile into a literature review or paper.
- **General writer** (creative / free-form) who wants an assistant that can pull from reference material but isn't bound by a citation style.

## 4. Core concepts / domain model

- **Project** — the unit of work. Has a `type` and, for research, a `reference_format` and a `grounding_mode`.
  - `freeform` — a single document. No sections, no citation style. Grounding is *assisted* (sources inform but don't constrain).
  - `structured` — ordered, optionally nested sections/chapters (e.g. an undergraduate project). No mandatory citation style.
  - `research` — structured + a required citation style + reference management. Grounding is *strict*.
- **Resource** — an ingested source (PDF / DOCX / URL) scoped to a project.
- **Chunk** — a retrievable, embedded slice of a resource, carrying a *locator* (page number, section heading, char offset) so citations can point back precisely.
- **Section** — a node in the document tree (the writing surface). Free-form projects have exactly one; structured/research have many, possibly nested.
- **Reference** — a bibliographic entry in CSL-JSON, optionally linked to a resource, used for in-text citations and the bibliography.
- **Thread / Message** — the chat with the assistant, persisted as AI SDK `UIMessage` parts.

## 5. Features

### 5.1 Resource ingestion
- Upload PDF/DOCX, or paste a URL. Show per-resource status: `pending → processing → ready → failed`.
- Pipeline: extract text → structure-aware chunk → embed → store in pgvector. Preserve locators (PDF page, DOCX/URL heading) on every chunk.
- PDF: text extraction with page tracking; OCR fallback for scanned pages (vision model or Tesseract).
- DOCX: text + heading structure extraction.
- URL: fetch + main-content extraction (readability-style), strip nav/boilerplate.
- Failures are recoverable and surfaced (e.g. "scanned PDF, OCR failed on 3 pages").
- Ingestion is asynchronous (see §7 background jobs).

### 5.2 Grounded chat
- Per-project chat. Retrieval is **scoped to that project's resources only**.
- Retrieval: hybrid (vector similarity + Postgres full-text), fused, optionally reranked, then top-k chunks passed as context.
- Generation: the model answers only from supplied chunks, emits citation markers per claim, and explicitly says when the corpus doesn't cover the question.
- UI renders streamed answer with inline citations and an expandable **Sources** panel (AI Elements `Sources`, `Reasoning`, `Message`).
- Modes (system-prompt + toolset presets): **Q&A**, **Brainstorm**, **Proofread**, **Edit**, **Draft**.

### 5.3 Writing surface
- TipTap editor. Document content stored as TipTap/ProseMirror JSON per section.
- AI actions operate on the document via **tool calls** that mutate the editor (insert, replace selection, restructure), not by dumping raw text — this gives controllable, reviewable edits and streaming-into-editor UX.
- Structured/research: section tree with reorder + nesting; per-section drafting that stays aware of the whole-project outline.

### 5.4 References and citation styles (research)
- Each research project picks a `reference_format`.
- References are stored as **CSL-JSON** (the canonical bibliographic format) and rendered with a **citeproc / citation.js** engine against the chosen **CSL style** — *do not hand-roll APA/MLA formatting rules.*
- The assistant can add a reference from a resource's metadata and insert in-text citations that bind to it.
- In-text citation markers in the document resolve, at export time, to correctly formatted citations + a generated bibliography.

### 5.5 Export
- Format-aware export keyed off project type:
  - `freeform` / `structured`: clean DOCX, PDF, Markdown.
  - `research`: title page, TOC, formatted headings, correctly formatted in-text citations, and a references/bibliography page in the selected CSL style.
- Pipeline: TipTap JSON (+ resolved citations) → DOCX/PDF. Use a JS docx generator and a citeproc pass for the bibliography; render in the user's chosen style.

## 6. Grounding architecture (the core of the product)

This is the part to get right. Treat "zero hallucination" as a system property you engineer toward, not a switch.

**Ingestion**
1. Extract text with locators (page/heading/offset).
2. Structure-aware chunking (split on headings/paragraphs; ~500–1000 tokens with light overlap). Store the locator on each chunk.
3. Embed each chunk; store the vector in pgvector. Keep the chunk's full text + locator + resource_id.

**Retrieval**
1. Embed the query.
2. Vector search (pgvector cosine, HNSW index) **and** Postgres full-text (`tsvector`) over the same chunks.
3. Fuse the two result sets (Reciprocal Rank Fusion) for recall on both semantic and keyword matches.
4. Optional cross-encoder rerank (Cohere/Voyage rerank) for precision on the top candidates.
5. Always filter by `project_id` (and `user_id`) — hard multi-tenant isolation.

**Generation**
- System prompt enforces: answer only from the provided context; attach a citation to every factual claim; if the context doesn't support an answer, say so explicitly and do not guess.
- Pass retrieved chunks with stable IDs the model cites by reference.
- Stream via AI SDK `streamText`; parse citation markers; map back to `{ resource, locator }` for the Sources UI.

**Faithfulness guardrail (optional, for strict mode)**
- Second pass: verify each emitted claim is entailed by its cited chunk(s) (LLM-as-judge or an NLI check). Flag or strip unsupported claims before display. This is the closest practical thing to "zero hallucination" and is what to enable for `research` projects.

## 7. Technical architecture

- **App:** TanStack Start (v1.x, production-ready). Server functions for ingestion triggers, retrieval, chat, export. Pin Start/Router versions.
- **Client data/state:** **TanStack Query (React Query)** owns all client-side server-state — fetching, caching, background refetch, and mutation invalidation. It is wired to the router via `@tanstack/react-router-ssr-query`: route loaders prefetch with `queryClient.ensureQueryData(...)`, components read the same cache entry with `useSuspenseQuery(...)`, and the cache dehydrates/hydrates across SSR. Server functions stay the fetchers; React Query owns the cache. Query keys + options are centralised (e.g. `src/lib/queries.ts`). Do **not** hand-roll `useState`+`useEffect` polling or use `router.invalidate()` as a data-refresh mechanism — use query `refetchInterval` and `invalidateQueries`.
- **AI:** Vercel AI SDK v6 (v5-compatible; v6 is additive). `streamText` / `generateText`, typed tools (`inputSchema`/`outputSchema`), Agent/ToolLoopAgent for the agentic editing loop. Persist `UIMessage` parts.
- **UI:** AI Elements (Conversation, Message, PromptInput, Reasoning, Sources, Tool) on shadcn/ui + Tailwind.
- **DB:** Postgres + **pgvector**, accessed via Drizzle. HNSW index on the embedding column. `tsvector` column + GIN index for full-text.
- **Editor:** TipTap; content as ProseMirror JSON.
- **File storage:** S3-compatible object store (Cloudflare R2 / Backblaze B2, or VPS-hosted) for uploaded PDFs/DOCX. Don't store blobs in Postgres.
- **Background jobs:** ingestion (parse → chunk → embed) and export must run off the request path. TanStack Start has no built-in queue — use a Postgres-backed worker (`graphile-worker` or `pg-boss`) or a hosted queue (Inngest / Trigger.dev). This is an early infra decision; pick before M1.
- **Embeddings + models:** choose an embedding model and fix its dimensionality in the schema (must match the column). Keep generation and embedding providers swappable via the AI SDK provider abstraction.

### Drizzle schema sketch (illustrative)

```ts
// projects
export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull(),
  type: text("type", { enum: ["freeform", "structured", "research"] }).notNull(),
  groundingMode: text("grounding_mode", { enum: ["assisted", "strict"] }).notNull().default("assisted"),
  referenceFormat: text("reference_format"), // 'apa' | 'mla' | 'chicago' | 'ieee' | 'harvard' | 'vancouver' | null
  title: text("title").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// resources
export const resources = pgTable("resources", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["pdf", "docx", "url"] }).notNull(),
  title: text("title").notNull(),
  sourceUrl: text("source_url"),
  storageKey: text("storage_key"),
  status: text("status", { enum: ["pending", "processing", "ready", "failed"] }).notNull().default("pending"),
  metadata: jsonb("metadata"), // author, year, publisher → feeds CSL
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// chunks  (dimensions MUST match the embedding model)
export const chunks = pgTable("chunks", {
  id: uuid("id").defaultRandom().primaryKey(),
  resourceId: uuid("resource_id").notNull().references(() => resources.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull(),
  content: text("content").notNull(),
  locator: jsonb("locator"), // { page?, heading?, charStart?, charEnd? }
  chunkIndex: integer("chunk_index").notNull(),
  embedding: vector("embedding", { dimensions: 1536 }),
}, (t) => [
  index("chunks_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  index("chunks_project_idx").on(t.projectId),
]);

// sections (document tree)
export const sections = pgTable("sections", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  order: integer("order").notNull(),
  title: text("title"),
  content: jsonb("content"), // TipTap / ProseMirror JSON
});

// references (bibliography)
export const references = pgTable("references", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  resourceId: uuid("resource_id"),
  cslJson: jsonb("csl_json").notNull(), // canonical bibliographic data
  citationKey: text("citation_key").notNull(),
});

// messages (AI SDK UIMessage parts)
export const messages = pgTable("messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  parts: jsonb("parts").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
```

### Assistant tools (AI SDK)
- `searchResources(query)` — RAG retrieval over the project corpus.
- `readSection(sectionId)` / `readOutline()` — current document state.
- `editSection({ sectionId, op })` — insert / replace-selection / restructure (TipTap mutation).
- `createSection`, `reorderSections`.
- `addReference(resourceId | cslJson)` / `insertCitation(referenceId, sectionId)`.
- `listResources()`.
- (optional, opt-in) `webSearch(query)` — separated from grounded mode.

## 8. Milestones

- **M0 — Foundations:** auth, project CRUD, Drizzle schema + pgvector + HMSW/FTS indexes, object storage, queue choice.
- **M1 — Ingestion:** PDF/DOCX/URL → extract → chunk → embed → store, with status tracking and async jobs.
- **M2 — Grounded chat:** hybrid retrieval + grounded generation + citations + AI Elements chat UI.
- **M3 — Writing surface:** TipTap + tool-call editing (brainstorm/proofread/edit/draft) + section tree per project type.
- **M4 — References:** CSL-JSON storage + citeproc rendering + reference-format selection + in-text citations.
- **M5 — Export:** format-aware DOCX/PDF/Markdown; research export with bibliography.
- **M6 — Hardening:** faithfulness guardrail, reranking, evals, cost controls.

## 9. Risks and open questions

- **"Zero hallucination" expectation.** Set it honestly in copy. Strict mode + citations + the faithfulness check is the real deliverable.
- **Queue / worker infra.** Not provided by TanStack Start — decide in M0; embedding and export are slow and must be async.
- **Embedding dimensionality is load-bearing.** Changing the model later means re-embedding the whole corpus. Pick deliberately; consider storing the model name per chunk.
- **Scanned PDFs / OCR quality** directly degrade grounding. Surface OCR confidence.
- **Cost.** Embeddings + reranking + two-pass generation add up. Cache embeddings; gate the faithfulness pass to strict mode.
- **Citation correctness across styles** is the academic-trust surface. Lean entirely on citeproc + CSL styles; don't reinvent.
- **Creative vs strict grounding.** Free-form projects should *loosen* grounding deliberately; make the mode explicit so users know when the assistant is constrained vs. inventive.

## 10. Success signals (v1)

- A research-project answer is traceable to specific chunks for every factual claim.
- Export produces a Word doc a supervisor would accept without reformatting citations.
- The assistant reliably says "not in your sources" instead of fabricating in strict mode.

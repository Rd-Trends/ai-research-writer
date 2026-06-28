<!-- intent-skills:start -->
## Skill Loading

Before editing files for a substantial task:
- Run `pnpm dlx @tanstack/intent@latest list` from the workspace root to see available local skills.
- If a listed skill matches the task, run `pnpm dlx @tanstack/intent@latest load <package>#<skill>` before changing files.
- Use the loaded `SKILL.md` guidance while making the change.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.
<!-- intent-skills:end -->

# AGENTS.md — AI Research Writer

Guidance for AI coding agents working in this repo. Read before generating code.

## Stack (current, June 2026)

- **TanStack Start v1.x** (React, Vite). Production-ready but still evolving — **pin** `@tanstack/react-start` and Router versions; treat bumps as planned work. RSC support lands as non-breaking v1.x additions.
- **TanStack Query (React Query)** for all client-side server-state — caching, background refetch, mutation invalidation. Integrated with the router via `@tanstack/react-router-ssr-query` (the `QueryClient` lives in router context and the cache hydrates across SSR). Pattern: loaders prefetch with `context.queryClient.ensureQueryData(opts)`, components read with `useSuspenseQuery(opts)`, mutations call `queryClient.invalidateQueries({ queryKey })`. Query keys + `queryOptions` are centralised in `src/lib/queries.ts`.
- **Vercel AI SDK v6** (v5-compatible; v6 is additive). Use `streamText` / `generateText`; tools use `inputSchema` / `outputSchema`; persist **UIMessage** parts (UIMessage = client state, ModelMessage = what goes to the model — the conversion is explicit).
- **AI Elements** on **shadcn/ui** + **Tailwind**. Install elements via `npx ai-elements@latest add <component>`; they land in your components dir and are yours to edit.
- **Postgres + pgvector**, **Drizzle ORM**. HNSW index for vectors, `tsvector` + GIN for full-text.
- **TipTap** editor; content stored as ProseMirror JSON.
- Package manager: **pnpm**. Editor: **Zed**. Formatting/lint: Prettier + ESLint (Biome disabled per project settings).

## Hard rules

1. **Grounded generation, not free generation.** The assistant answers from the project's ingested chunks only. Every factual claim carries a citation to a chunk. If retrieval doesn't support an answer, the assistant says so — it does not fill gaps from model memory. This is the product; do not "helpfully" relax it.
2. **Scope every retrieval/query by `project_id` (and `user_id`).** Multi-tenant isolation is non-negotiable.
3. **Don't hand-roll citation formatting.** References are CSL-JSON; rendering goes through a citeproc / citation.js engine against CSL styles. No bespoke APA/MLA string building.
4. **Embedding dimensionality must match the column.** Don't change embedding models casually — it invalidates the whole corpus.
5. **Long work (parse / chunk / embed / export) is async.** Never block a request on it. Use the configured queue/worker.
6. **Don't invent library APIs.** AI SDK, TanStack Start, and Drizzle move fast — verify against current docs (see MCP/Context7 below) instead of generating from memory.
7. **No HTML `<form>` tags inside React components driving AI flows** — use explicit `onClick`/`onChange` handlers.

## Conventions

- Server logic in TanStack Start server functions; keep retrieval, generation, and export server-side.
- AI editor mutations happen via **tool calls** (insert / replace-selection / restructure), not raw text dumps.
- Drizzle migrations are the source of truth for schema; never edit the DB out of band.
- Prefer hybrid retrieval (vector + FTS, fused) over vector-only.
- Client server-state goes through **React Query**: read prefetched data with `useSuspenseQuery`, mutate with `useMutation` + `invalidateQueries`. Don't fetch in components with `useState`/`useEffect`, don't poll by hand (use `refetchInterval`), and don't use `router.invalidate()` as a data-refresh mechanism. Define query keys/options in `src/lib/queries.ts`.

---

## Skills / MCP / tooling to install

There are two ways to give your agent leverage. **Skills** are packaged context for coding agents (Claude Code and compatible). **MCP servers** are live tool/data connections. **Rules** (this file) carry conventions. Use all three.

### Skills (if you drive the build with Claude Code — runs fine in Zed's terminal)

- **AI Elements skill** — teaches the agent to build AI SDK chat UIs correctly:
  ```
  npx skills add vercel/ai-elements
  ```
- **shadcn skills (CLI v4+)** — gives agents correct component context (Radix + Base UI primitives, current APIs, registry workflows, and when to call the CLI). `shadcn init` also scaffolds TanStack Start templates directly. See `ui.shadcn.com` → skills/CLI v4.

### MCP servers (works with Zed context servers and Claude Code)

- **shadcn MCP** (official) — lets the agent browse/search/install components from the registry against live specs instead of guessing props. Docs: `ui.shadcn.com/docs/mcp`.
- **Context7 MCP** — up-to-date docs for fast-moving libs (AI SDK v6, TanStack Start, Drizzle, pgvector). This is the single biggest reducer of hallucinated APIs in this repo.
- **Postgres MCP** (read-only) — schema introspection so the agent writes Drizzle queries that match reality. Keep it read-only; do not grant write access to an agent.
- *(optional)* **Playwright MCP** — for driving/checking the UI in tests.

### Rules

- Keep this `AGENTS.md` at the repo root. Zed's agent reads project rules; Claude Code reads `AGENTS.md`/`CLAUDE.md`. Keep the "Hard rules" section short and current — it's the highest-leverage context.

---

## Quick map for an agent picking up a task

- New UI? → check AI Elements / shadcn registry via MCP, install, then customize. Don't write chat primitives from scratch.
- Touching retrieval? → it must be project-scoped, hybrid, and feed cited chunks into generation.
- Touching the assistant's output? → citations + refusal-when-unsupported are mandatory in strict mode.
- Touching references/export? → CSL-JSON + citeproc + the selected CSL style.
- Adding slow work? → put it on the queue.

# Folder Structure — AI Research Writer

How code is organized in `src/`, and where new code goes. The guiding rule: **route-specific code lives next to its route; only genuinely shared code is hoisted.**

## Top-level map

```
src/
  routes/         File-based routes (TanStack Router). The app's URL tree.
  components/      Shared UI used by 2+ routes. NOT route-specific.
    ui/            shadcn/ui + AI Elements primitives (button, dialog, …). Generated; yours to edit.
  server/          Server-only logic: server fns, ingest pipeline, queue, storage.
  worker/          pg-boss worker entrypoint + job handlers (long async work).
  db/              Drizzle client + schema (schema is source of truth).
  lib/             Cross-cutting helpers: auth, queries.ts (query keys/options), utils.
  hooks/           Shared React hooks (use-mobile, …).
  contexts/        React context providers (theme, …).
  router.tsx       Router + QueryClient + SSR-query wiring.
  routeTree.gen.ts Generated — never edit by hand.
  styles.css
```

## The colocation rule

TanStack Router treats files under `src/routes/` as routes — **except** anything whose file or folder name starts with `-` (the route-file ignore prefix). Those are skipped by route generation, so they're the place to put code that belongs to a route but isn't a route.

Use a **`-components/`** folder (and `-hooks/`, `-lib/` as needed) beside the route that owns them:

```
src/routes/
  dashboard/
    route.tsx                 layout for /dashboard
    index.tsx                 /dashboard
    -components/
      dashboard-shell.tsx     sidebar/shell — only used under /dashboard
    projects/
      index.tsx               /dashboard/projects
      $projectId.tsx          /dashboard/projects/:projectId
      -components/
        new-project-dialog.tsx
        sources-panel.tsx
```

A component imported by exactly one route subtree belongs in that subtree's `-components/`. The moment a second, unrelated route needs it, hoist it to `src/components/`.

### Decision: where does a component go?

| Used by… | Put it in |
|---|---|
| One route (or one route + its children) | `src/routes/<that-route>/-components/` |
| Multiple unrelated routes | `src/components/` |
| It's a design-system primitive (button, dialog, input) | `src/components/ui/` (via shadcn CLI) |

Same logic for route-local hooks/helpers: `-hooks/`, `-lib/`. Truly shared ones stay in `src/hooks/`, `src/lib/`.

## Applying it to what's here now

These currently sit flat in `src/components/` but are route-specific — they should move under the route that owns them:

- `dashboard-shell.tsx` → `src/routes/dashboard/-components/`
- `page-header.tsx` → `src/routes/dashboard/-components/` (used across dashboard pages)
- `new-project-dialog.tsx` → `src/routes/dashboard/projects/-components/`
- `sources-panel.tsx` → `src/routes/dashboard/projects/-components/`

Imports stay clean via the `@/*` alias, e.g.
`import { SourcesPanel } from "@/routes/dashboard/projects/-components/sources-panel"`.
(Relative imports `./-components/sources-panel` are also fine from the route file.)

`src/components/ui/*` stays put — those are shared primitives.

## Conventions

- **Files/folders:** kebab-case (`new-project-dialog.tsx`, `-components/`). Matches the existing tree.
- **Route files** own data loading (`loader` prefetches via `context.queryClient.ensureQueryData`) and compose `-components/`. Keep the route file thin; push markup into colocated components. See `src/routes/dashboard/projects/$projectId.tsx`.
- **Server state** goes through React Query — query keys/options live in `src/lib/queries.ts`, never inline in a `-components/` file. (See AGENTS.md → Conventions.)
- **Server logic** never lives under `routes/`; it goes in `src/server/` as server functions. Route files call those.
- **Don't import a route's `-components/` from another route.** If you need to, it's shared — hoist it to `src/components/`.
- **`routeTree.gen.ts` is generated.** Don't edit it; the router plugin regenerates it on dev/build.

> See `AGENTS.md` for stack rules (grounded generation, project-scoping, async work) and `PRD.md` for product scope.

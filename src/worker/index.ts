/**
 * Background worker entry point. Ingestion (parse → chunk → embed) must run off
 * the request path (PRD §7, AGENTS rule 5). Run alongside the app with:
 *
 *   pnpm dev:worker
 *
 * Env is loaded from `.env` BEFORE importing anything that reads it at module
 * scope (the db client opens a connection on import), then we hand off to
 * `run.ts` via a dynamic import.
 */
try {
  process.loadEnvFile()
} catch {
  // In production, env vars come from the environment, not a .env file.
}

const { runWorker } = await import("./run.ts")

await runWorker()

export {}

import { PgBoss } from "pg-boss"

/**
 * Postgres-backed job queue (pg-boss). Chosen over a hosted queue because we
 * already run Postgres and ingestion/export are the only async workloads (PRD
 * §7). pg-boss manages its own `pgboss` schema on `start()`.
 *
 * The producer (server functions) and the consumer (`src/worker`) share this
 * module so the queue name stays in one place.
 */

export const INGEST_QUEUE = "ingest-resource"

export type IngestJob = {
  resourceId: string
}

let bossPromise: Promise<PgBoss> | null = null

/** Lazily start a shared pg-boss instance and ensure queues exist. */
export function getBoss(): Promise<PgBoss> {
  if (!bossPromise) {
    bossPromise = (async () => {
      const boss = new PgBoss({
        connectionString: process.env.DATABASE_URL!,
      })
      boss.on("error", (err: Error) => console.error("[pg-boss]", err))
      await boss.start()
      await boss.createQueue(INGEST_QUEUE)
      return boss
    })()
  }
  return bossPromise
}

/** Enqueue a resource for asynchronous ingestion. */
export async function enqueueIngest(job: IngestJob): Promise<void> {
  const boss = await getBoss()
  await boss.send(INGEST_QUEUE, job, {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
  })
}

import type { Job } from "pg-boss"
import { ingestResource } from "@/server/ingest/pipeline"
import { getBoss, INGEST_QUEUE, type IngestJob } from "@/server/queue"

export async function runWorker() {
  const boss = await getBoss()

  await boss.work<IngestJob>(INGEST_QUEUE, async (jobs: Job<IngestJob>[]) => {
    for (const job of jobs) {
      console.log(`[worker] ingest start: resource ${job.data.resourceId}`)
      await ingestResource(job.data.resourceId)
    }
  })

  console.log(`[worker] ready, listening on "${INGEST_QUEUE}"`)

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, async () => {
      console.log(`[worker] ${signal} received, shutting down…`)
      try {
        await boss.stop({ graceful: true })
      } finally {
        process.exit(0)
      }
    })
  }
}

import { randomUUID } from "node:crypto"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"

/**
 * Object storage for uploaded source files (PDF/DOCX). Blobs never live in
 * Postgres (PRD §7). Two drivers:
 *   - `s3`    — any S3-compatible store (Cloudflare R2 / Backblaze B2 / MinIO).
 *   - `local` — filesystem under `.storage/`, the zero-config dev default.
 *
 * The driver is chosen by whether S3 env vars are present, so local dev works
 * out of the box while production points at a real bucket.
 */

const bucket = process.env.S3_BUCKET
const endpoint = process.env.S3_ENDPOINT
const region = process.env.S3_REGION ?? "auto"
const accessKeyId = process.env.S3_ACCESS_KEY_ID
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY

const useS3 = Boolean(bucket && accessKeyId && secretAccessKey)

const LOCAL_ROOT = join(process.cwd(), ".storage")

let s3: S3Client | null = null
function getS3(): S3Client {
  if (!s3) {
    s3 = new S3Client({
      region,
      endpoint,
      // R2/B2/MinIO require path-style addressing.
      forcePathStyle: Boolean(endpoint),
      credentials: {
        accessKeyId: accessKeyId!,
        secretAccessKey: secretAccessKey!,
      },
    })
  }
  return s3
}

/** Build a stable, collision-free storage key for an upload. */
export function buildStorageKey(projectId: string, filename: string): string {
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_")
  return `projects/${projectId}/resources/${randomUUID()}-${safe}`
}

export async function putObject(key: string, body: Uint8Array): Promise<void> {
  if (useS3) {
    await getS3().send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: body })
    )
    return
  }
  const path = join(LOCAL_ROOT, key)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, body)
}

export async function getObject(key: string): Promise<Uint8Array> {
  if (useS3) {
    const res = await getS3().send(
      new GetObjectCommand({ Bucket: bucket, Key: key })
    )
    const bytes = await res.Body?.transformToByteArray()
    if (!bytes) throw new Error(`Empty object: ${key}`)
    return bytes
  }
  return new Uint8Array(await readFile(join(LOCAL_ROOT, key)))
}

export async function deleteObject(key: string): Promise<void> {
  if (useS3) {
    await getS3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    return
  }
  await unlink(join(LOCAL_ROOT, key)).catch(() => {})
}

export const storageDriver = useS3 ? "s3" : "local"

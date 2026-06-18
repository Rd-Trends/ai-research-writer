import { createOpenAI } from "@ai-sdk/openai"

/**
 * Generation model for grounded chat. Kept swappable via the AI SDK provider
 * abstraction (PRD §7): override with `CHAT_MODEL_ID` without touching call
 * sites. Defaults to a capable, low-latency model that follows the strict
 * "cite or refuse" grounding contract well.
 *
 * Embeddings live in `src/lib/embeddings.ts` and are deliberately a separate,
 * dimensionality-locked concern.
 */
export const CHAT_MODEL_ID = process.env.CHAT_MODEL_ID ?? "gpt-4.1-mini"

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY })

export const chatModel = openai(CHAT_MODEL_ID)

import { describe, expect, it } from "vitest"
import { chunkBlocks } from "./chunk"
import type { ExtractedBlock } from "./types"

const para = (n: number, chars: number) =>
  `P${n} ` + "lorem ipsum dolor ".repeat(Math.ceil(chars / 18)).slice(0, chars)

describe("chunkBlocks", () => {
  it("returns no chunks for empty input", () => {
    expect(chunkBlocks([])).toEqual([])
  })

  it("keeps a small document as a single chunk and preserves the locator", () => {
    const blocks: ExtractedBlock[] = [
      { text: "Hello world.\n\nSecond paragraph.", page: 4 },
    ]
    const chunks = chunkBlocks(blocks)
    expect(chunks).toHaveLength(1)
    expect(chunks[0].content).toContain("Hello world.")
    expect(chunks[0].content).toContain("Second paragraph.")
    expect(chunks[0].locator.page).toBe(4)
    expect(chunks[0].chunkIndex).toBe(0)
  })

  it("splits a large document into multiple, contiguously-indexed chunks", () => {
    const blocks: ExtractedBlock[] = Array.from({ length: 12 }, (_, i) => ({
      text: para(i, 900),
      heading: "Background",
    }))
    const chunks = chunkBlocks(blocks)
    expect(chunks.length).toBeGreaterThan(1)
    chunks.forEach((c, i) => {
      expect(c.chunkIndex).toBe(i)
      expect(c.content.length).toBeGreaterThan(0)
      expect(c.locator.heading).toBe("Background")
    })
  })

  it("carries an overlap tail between consecutive chunks", () => {
    const blocks: ExtractedBlock[] = Array.from({ length: 8 }, (_, i) => ({
      text: para(i, 800),
    }))
    const chunks = chunkBlocks(blocks)
    expect(chunks.length).toBeGreaterThan(1)
    // The end of chunk 0 should reappear at the start of chunk 1 (overlap).
    const tail = chunks[0].content.slice(-40)
    expect(chunks[1].content.includes(tail.trim().split(" ")[0])).toBe(true)
  })

  it("hard-splits a single oversized paragraph", () => {
    const huge = "This is a sentence. ".repeat(400) // ~8000 chars, no blank lines
    const chunks = chunkBlocks([{ text: huge, page: 1 }])
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((c) => c.locator.page === 1)).toBe(true)
  })
})

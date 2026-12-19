import { describe, expect, it } from "vitest";
import { chunkText } from "./chunk";

const sentence = (n: number): string => `Dies ist Satz Nummer ${n} mit etwas Fülltext dahinter. `;

describe("chunkText", () => {
  it("returns nothing for empty input", () => {
    expect(chunkText("")).toEqual([]);
  });

  it("keeps short text in one chunk at offset 0", () => {
    const chunks = chunkText("Ein kurzer Satz.");
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.offset).toBe(0);
  });

  it("reports offsets that address the chunk exactly in the source text", () => {
    const text = Array.from({ length: 60 }, (_, i) => sentence(i)).join("");
    for (const chunk of chunkText(text)) {
      expect(text.slice(chunk.offset, chunk.offset + chunk.text.length)).toBe(chunk.text);
    }
  });

  it("splits long text and loses no character", () => {
    const text = Array.from({ length: 60 }, (_, i) => sentence(i)).join("");
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((c) => c.text).join("")).toBe(text);
  });

  it("respects the size budget", () => {
    const text = Array.from({ length: 60 }, (_, i) => sentence(i)).join("");
    for (const chunk of chunkText(text, 400)) {
      expect(chunk.text.length).toBeLessThanOrEqual(400);
    }
  });

  it("hard-splits a single oversized sentence with overlap", () => {
    const text = "A".repeat(2500); // no sentence boundary at all
    const chunks = chunkText(text, 500);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(500);
      expect(text.slice(chunk.offset, chunk.offset + chunk.text.length)).toBe(chunk.text);
    }
    // overlap means the pieces together cover more than the raw length
    const covered = chunks.reduce((sum, c) => sum + c.text.length, 0);
    expect(covered).toBeGreaterThan(text.length);
  });
});

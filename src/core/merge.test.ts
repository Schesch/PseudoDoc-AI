import { describe, expect, it } from "vitest";
import { mergeSpans } from "./merge";
import type { Span } from "./types";

const span = (start: number, end: number, over: Partial<Span> = {}): Span => ({
  start,
  end,
  text: "x",
  type: "PERSON",
  source: "ner",
  confidence: 0.5,
  ...over,
});

describe("mergeSpans", () => {
  it("addiert keine Konfidenzen und vergleicht keine Scores verschiedener Modelle", () => {
    const a = span(0, 8, { model: "a", confidence: 0.55 });
    const b = span(0, 8, { model: "b", confidence: 0.99 });
    expect(mergeSpans([b, a])).toEqual([a]);
    expect(mergeSpans([a, b])).toEqual([a]);
  });
  it("validator wins over an overlapping NER span", () => {
    const r = mergeSpans([
      span(0, 10, { source: "ner", type: "PERSON" }),
      span(2, 8, { source: "validator", type: "EMAIL", confidence: 0.95 }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]!.source).toBe("validator");
  });

  it("keeps non-overlapping spans, ordered by position", () => {
    const r = mergeSpans([span(6, 10), span(0, 5)]);
    expect(r.map((s) => s.start)).toEqual([0, 6]);
  });

  it("longer span wins when source and everything else is equal", () => {
    const r = mergeSpans([span(0, 4, { source: "ner" }), span(0, 8, { source: "ner" })]);
    expect(r).toHaveLength(1);
    expect(r[0]!.end).toBe(8);
  });
});

/** Resolve overlapping spans deterministically.
 *  Priority: validator > NER, then longer, then stable model order. Greedy
 *  best-first selection guarantees the strongest span wins each overlap. */
import type { Span } from "./types";

const rank = (s: Span): number => (s.source === "validator" ? 1 : 0);
const len = (s: Span): number => s.end - s.start;
const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

export function mergeSpans(spans: Span[]): Span[] {
  const ranked = [...spans].sort(
    // Scores verschiedener Modelle sind nicht miteinander kalibriert.
    (a, b) => rank(b) - rank(a) || len(b) - len(a) ||
      (a.model !== b.model ? (a.model ?? "").localeCompare(b.model ?? "") : b.confidence - a.confidence),
  );
  const kept: Span[] = [];
  for (const s of ranked) {
    if (!kept.some((k) => overlaps(k, s))) kept.push(s);
  }
  return kept.sort((a, b) => a.start - b.start);
}

import { expect, it } from "vitest";
import { decodeGliner, flatGlinerSpans, GLINER_LABELS, packGliner } from "./gliner";
import type { Span } from "../core/types";

it("erhält UTF-16-Offsets trotz Kleinschreibung, Akzenten und wiederholten Namen", () => {
  const pieces: string[] = [];
  const text = "📄 İpek Zinntal, İpek Zinntal — Città";
  const [input] = packGliner(text, (piece) => { pieces.push(piece); return [1]; });
  expect(pieces).toContain("i̇pek");
  expect(input!.words.map((w) => text.slice(w.start, w.end))).toEqual(["📄", "İpek", "Zinntal", ",", "İpek", "Zinntal", "—", "Città"]);
  expect(input!.queries).toHaveLength(Object.keys(GLINER_LABELS).length);
  expect(input!.ids).toHaveLength(input!.positions.length + input!.positions[0]!);
});

it("teilt lange Eingaben überlappend ohne Textverlust und verweigert unlesbare Einzelwörter", () => {
  const text = "Wort ".repeat(650);
  const inputs = packGliner(text, () => [1, 2]);
  expect(inputs.length).toBeGreaterThan(2);
  expect(inputs.every((p) => p.ids.length <= 512 && p.words.length <= 256)).toBe(true);
  const starts = new Set(inputs.flatMap((p) => p.words.map((w) => w.start)));
  expect(starts.size).toBe(650);
  expect(() => packGliner("defekt", (piece) => piece === "defekt" ? [] : [1])).toThrow("tokenisieren");
});

it("decodiert echte Halbintervall-Grenzen, Abstention und ungültige Scores sicher", () => {
  const text = "Mara Zinntal";
  const input = packGliner(text, () => [1])[0]!;
  const n = Object.keys(GLINER_LABELS).length;
  const output = { indices: new BigInt64Array(n * 2), logits: new Float32Array(n), valid: new Uint8Array(n), nulls: new Float32Array(n).fill(-1), candidates: 1 };
  output.indices[1] = 2n; output.logits[0] = 3; output.valid[0] = 1;
  expect(decodeGliner(text, input, output)[0]).toMatchObject({ text, type: "PERSON", start: 0, end: text.length });
  output.nulls[0] = 0.01;
  expect(decodeGliner(text, input, output)).toEqual([]);
  output.nulls[0] = -1; output.indices[1] = 3n;
  expect(() => decodeGliner(text, input, output)).toThrow("Wortpositionen");
  output.indices[1] = 2n; output.logits[0] = NaN;
  expect(() => decodeGliner(text, input, output)).toThrow("Score");
});

it("löst Überschneidungen nach Gesamtscore statt gierigem Einzelmaximum", () => {
  const s = (start: number, end: number, confidence: number): Span => ({ start, end, confidence, text: "synthetisch", type: "PERSON", source: "ner" });
  const a = s(0, 4, 0.6), b = s(4, 8, 0.6);
  expect(flatGlinerSpans([s(0, 8, 0.99), a, b, a])).toEqual([a, b]);
});

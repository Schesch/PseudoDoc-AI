import { expect, it, vi } from "vitest";
import type { Page } from "tesseract.js";
import { ocrPage, ocrIsReadable, ocrSpanBoxes, uncoveredInk } from "./text";
import { prepareOcrDocument } from "./document";
import type { PdfDocument } from "../pdf/engine";
import type { OcrClient } from "./client";

it("führt Wörter positionsgetreu zurück und sperrt schlechte oder unbedeckte Bildinhalte", () => {
  const data = { confidence: 95, blocks: [{ paragraphs: [{ lines: [{ words: [
    { text: "Nora", confidence: 99, bbox: { x0: 3, y0: 3, x1: 15, y1: 12 } },
    { text: "Testini", confidence: 95, bbox: { x0: 18, y0: 3, x1: 39, y1: 12 } },
  ] }] }] }] } as unknown as Page;
  const parsed = ocrPage(data, 3, 60, 30);
  expect(parsed.text).toBe("Nora Testini\n");
  expect(parsed.words[1]!.start).toBe(5);
  expect(ocrIsReadable(parsed)).toBe(true);
  expect(ocrSpanBoxes(parsed, 0, 12)).toEqual([{ x0: 0, y0: 0, x1: 14, y1: 5 }]);
  expect(() => ocrSpanBoxes(parsed, -1, 3)).toThrow();
  expect(() => ocrPage({ ...data, confidence: 101 }, 3, 60, 30)).toThrow();
  expect(ocrIsReadable({ ...parsed, confidence: 84 })).toBe(false);
  const pixels = new Uint8ClampedArray(60 * 30 * 4).fill(255);
  pixels.fill(0, (24 * 60 + 50) * 4, (24 * 60 + 50) * 4 + 3);
  expect(uncoveredInk(pixels, 60, 30, parsed, 3)).toBe(1);
});

it("sperrt zu große Rasterseiten vor Rendering/OCR und auch direkt im Exportpfad", async () => {
  const original: PdfDocument = {
    pageCount: () => 1, pageSize: () => ({ width: 2000, height: 2000 }),
    pageText: () => "", imageCoverage: () => 1,
    renderPagePng: vi.fn(), spanBoxes: vi.fn(), findBoxes: vi.fn(),
    redactAndExport: vi.fn(), destroy: vi.fn(),
  };
  const recognize = vi.fn();
  const result = await prepareOcrDocument(original, { recognize } as unknown as OcrClient, new AbortController().signal);
  expect(result.support[0]!.analysable).toBe(false);
  expect(original.renderPagePng).not.toHaveBeenCalled();
  expect(recognize).not.toHaveBeenCalled();
  expect(() => result.doc.redactAndExport([], [], { ranges: [] })).toThrow("blockieren");
  expect(original.redactAndExport).not.toHaveBeenCalled();
});

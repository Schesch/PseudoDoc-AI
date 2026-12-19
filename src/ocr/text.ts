import type { Page } from "tesseract.js";
import type { PdfBox } from "../pdf/engine";

export const OCR_SCALE = 3;
export const OCR_MAX_PIXELS = 12_000_000;
// Vor dem Spike festgelegt: konservative Freigabe für klar gedruckten Text.
export const OCR_MIN_CONFIDENCE = 85;
export const OCR_MIN_WORD_CONFIDENCE = 55;
export interface OcrWord {
  text: string; start: number; end: number; confidence: number; line: number; box: PdfBox;
}
export interface OcrPage { text: string; confidence: number; words: OcrWord[] }

/** Eigener Textindex aus denselben Wörtern, die die Boxen liefern; keine geratenen Offsets. */
export function ocrPage(data: Page, scale: number, width: number, height: number): OcrPage {
  if (!Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 100 || ![scale, width, height].every(Number.isFinite) || !(scale > 0) || !(width > 0 && height > 0)) throw new Error("Ungültige OCR-Antwort");
  let text = "";
  let line = 0;
  const words: OcrWord[] = [];
  for (const block of data.blocks ?? []) for (const paragraph of block.paragraphs) for (const row of paragraph.lines) {
    for (const word of row.words) {
      if (!word.text.trim()) continue;
      const { x0, y0, x1, y1 } = word.bbox;
      if (![x0, y0, x1, y1, word.confidence].every(Number.isFinite) || word.confidence < 0 || word.confidence > 100 || x0 < 0 || y0 < 0 || x0 >= width || y0 >= height || x1 <= x0 || y1 <= y0 || x1 > width + 1 || y1 > height + 1) {
        throw new Error("OCR-Koordinaten nicht sicher zuordenbar");
      }
      if (text && !text.endsWith("\n")) text += " ";
      const start = text.length;
      text += word.text;
      words.push({ text: word.text, start, end: text.length, confidence: word.confidence, line,
        box: { x0: x0 / scale, y0: y0 / scale, x1: Math.min(x1,width) / scale, y1: Math.min(y1,height) / scale } });
    }
    if (text && !text.endsWith("\n")) text += "\n";
    line++;
  }
  return { text, words, confidence: data.confidence };
}

/** Konservativer Drucktext-Guard: sichtbare dunkle Pixel außerhalb der Wortboxen
 * sind NICHT automatisch analysiert. Keine Handschrift-/Grafikfreigabe daraus.
 * ponytail: weißer Hintergrund; farbige Scans bleiben bis eigener Kalibrierung gesperrt. */
export function uncoveredInk(data: Uint8ClampedArray, width: number, height: number, page: OcrPage, scale: number): number {
  if (data.length !== width * height * 4) throw new Error("Ungültige OCR-Bilddaten");
  const covered = new Uint8Array(width * height);
  for (const { box } of page.words) {
    const x0 = Math.max(0, Math.floor(box.x0 * scale) - 3), x1 = Math.min(width, Math.ceil(box.x1 * scale) + 3);
    const y0 = Math.max(0, Math.floor(box.y0 * scale) - 3), y1 = Math.min(height, Math.ceil(box.y1 * scale) + 3);
    for (let y = y0; y < y1; y++) covered.fill(1, y * width + x0, y * width + x1);
  }
  let missing = 0;
  for (let pixel = 0; pixel < covered.length; pixel++) {
    const i = pixel * 4;
    if (!covered[pixel] && data[i + 3]! > 128 && Math.min(data[i]!, data[i + 1]!, data[i + 2]!) < 200) missing++;
  }
  return missing;
}

// Einzelne Zeichen und unsichere Wörter können Fehlablesungen einer Zeichnung
// sein. Sie erklären allein keine Bildtinte. Native, räumlich belegte PDF-Wörter
// werden separat mit ihrer tatsächlichen Textschicht abgeglichen.
export function explainsImageInk(word:OcrWord){
 return word.confidence>=85&&(word.text.match(/[\p{L}\p{N}]/gu)?.length??0)>=3;
}

export function ocrIsReadable(page: OcrPage): boolean {
  return page.words.length > 0 && page.confidence >= OCR_MIN_CONFIDENCE &&
    page.words.every((word) => word.confidence >= OCR_MIN_WORD_CONFIDENCE);
}

export function ocrSpanBoxes(page: OcrPage, start: number, end: number): PdfBox[] {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > page.text.length) throw new Error("Ungültige OCR-Textposition");
  const lines = new Map<number, PdfBox>();
  for (const word of page.words) {
    if (word.start >= end || word.end <= start) continue;
    const box = lines.get(word.line);
    // Ganze Wortpixel entfernen, auch wenn der Treffer nur ein Teilwort abdeckt.
    const padded = { x0: Math.max(0, word.box.x0 - 1), y0: Math.max(0, word.box.y0 - 1), x1: word.box.x1 + 1, y1: word.box.y1 + 1 };
    lines.set(word.line, box ? { x0: Math.min(box.x0, padded.x0), y0: Math.min(box.y0, padded.y0), x1: Math.max(box.x1, padded.x1), y1: Math.max(box.y1, padded.y1) } : padded);
  }
  if (!lines.size) throw new Error("OCR-Treffer ohne Bildposition");
  return [...lines.values()];
}

import { OPS, type PDFPageProxy } from 'pdfjs-dist';
import type { GraphicRect } from './types';
/** Einfache Briefkopf-/Tabellenlinien. Freie Pfade und eingebettete Bilder bleiben in der Vorschau. */
export async function sourceGraphics(page: PDFPageProxy) {
  const ops = await page.getOperatorList(),
    boxes: GraphicRect[] = [];
  if (ops.fnArray.length > 80000) throw Error('resources');
  let supported = true,
    image = false,
    hidden = false;
  for (const [i, op] of ops.fnArray.entries()) {
    const args = ops.argsArray[i] ?? [];
    if (
      op === OPS.paintImageXObject ||
      op === OPS.paintInlineImageXObject ||
      op === OPS.paintImageMaskXObject
    ) {
      image = true;
      supported = false;
    }
    if (op === OPS.setTextRenderingMode && args[0] !== 0) {
      hidden = true;
      supported = false;
    }
    if (op !== OPS.constructPath) continue;
    const path = args[1]?.[0] as Float32Array | undefined;
    if (
      args[0] !== OPS.fill ||
      args[1]?.length !== 1 ||
      !path ||
      path.length !== 13 ||
      path[0] !== 0 ||
      path[3] !== 1 ||
      path[6] !== 1 ||
      path[9] !== 1 ||
      path[12] !== 4
    ) {
      supported = false;
      continue;
    }
    if (!args[2] || args[2].length !== 4) {
      supported = false;
      continue;
    }
    const [x, y, x2, y2] = args[2] as [number, number, number, number],
      w = x2 - x,
      h = y2 - y;
    const points = [1, 4, 7, 10].map((j) => [path[j], path[j + 1]]);
    if (
      ![x, y, w, h].every(Number.isFinite) ||
      w <= 0 ||
      h <= 0 ||
      Math.min(w, h) > 8 ||
      boxes.length >= 12 ||
      points.some(
        ([a, b], j) =>
          (a !== x && a !== x2) ||
          (b !== y && b !== y2) ||
          (a !== points[(j + 1) % 4]![0] && b !== points[(j + 1) % 4]![1]),
      ) ||
      new Set(points.map((a) => a.join(','))).size !== 4
    ) {
      supported = false;
      continue;
    }
    boxes.push({ x, y, w, h });
  }
  return { boxes, supported, image, hidden };
}

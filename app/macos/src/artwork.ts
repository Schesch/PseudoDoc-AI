import { paintedPage } from './painted';
import { OPS, type PDFPageProxy } from 'pdfjs-dist';
import { plan, type Sheet } from '../../pro/src/layout';
import { equalPixels, makePdf, openPdf, pixels } from '../../pro/src/pdf';
import type { Page, Area } from '../../pro/src/types';

// Ausschließlich neu erzeugte Geometrie, nie Streams, eingebettete Schriften oder Rohobjekte übernehmen.
const paint = new Map<number, string>([
  [OPS.fill, 'f'],
  [OPS.eoFill, 'f*'],
  [OPS.stroke, 'S'],
  [OPS.closeStroke, 's'],
  [OPS.fillStroke, 'B'],
  [OPS.eoFillStroke, 'B*'],
]);
const pathFields = [[2, 'm'], [2, 'l'], [6, 'c'], null, [0, 'h']] as const;
const skip = new Set<number>([
  OPS.dependency,
  OPS.beginText,
  OPS.endText,
  OPS.setFont,
  OPS.setTextMatrix,
  OPS.moveText,
  OPS.setLeading,
  OPS.nextLine,
  OPS.showText,
  OPS.setLeadingMoveText,
  OPS.setCharSpacing,
  OPS.setWordSpacing,
  OPS.setHScale,
  OPS.setTextRise,
  OPS.setTextRenderingMode,
  OPS.beginMarkedContent,
  OPS.beginMarkedContentProps,
  OPS.endMarkedContent,
]);
function unit(n: number) {
  if (!Number.isFinite(n) || Math.abs(n) > 20000) throw Error('geometry');
  return n.toFixed(5).replace(/\.?0+$/, '');
}
async function graphics(page: PDFPageProxy, removed: Region[]) {
  // Bei einer Auswahl nur eindeutig getrennte Pfade im untransformierten
  // Koordinatensystem erhalten. Auch unsichtbare/überdeckte Pfade mitzählen.
  const height = page.view[3]!;
  if (removed.length && (page.rotate || page.userUnit !== 1 || page.view[0] !== 0 || page.view[1] !== 0))
    return;
  let stroke = 1,
    miter = 10,
    comparisons = 0;
  const ops = await page.getOperatorList();
  const result = ['q'];
  let depth = 0,
    coords = 0;
  for (const [i, op] of ops.fnArray.entries()) {
    if (skip.has(op)) continue;
    const args = ops.argsArray[i] ?? [];
    if (op === OPS.save) {
      if (++depth > 64) return;
      result.push('q');
    } else if (op === OPS.restore) {
      if (--depth < 0) return;
      result.push('Q');
    } else if (op === OPS.transform && args.length === 6) {
      if (removed.length && [1, 0, 0, 1, 0, 0].some((v, j) => v !== args[j])) return;
      result.push(Array.from(args, unit).join(' ') + ' cm');
    } else if (op === OPS.setLineWidth) {
      stroke = Math.max(stroke, Math.abs(args[0]));
      result.push(unit(args[0]) + ' w');
    } else if (op === OPS.setLineJoin) result.push(unit(args[0]) + ' j');
    else if (op === OPS.setLineCap) result.push(unit(args[0]) + ' J');
    else if (op === OPS.setMiterLimit) {
      miter = Math.max(miter, Math.abs(args[0]));
      result.push(unit(args[0]) + ' M');
    } else if (op === OPS.setFillRGBColor || op === OPS.setStrokeRGBColor) {
      const c = args[0];
      if (typeof c !== 'string' || !/^#[a-f\d]{6}$/i.test(c)) return;
      result.push(
        [1, 3, 5].map((k) => unit(parseInt(c.slice(k, k + 2), 16) / 255)).join(' ') +
          (op === OPS.setFillRGBColor ? ' rg' : ' RG'),
      );
    } else if (op === OPS.constructPath) {
      if (args[0] === OPS.endPath && !args[1]?.[0]) continue;
      const data = args[1]?.[0],
        end = paint.get(args[0]);
      if (!(data instanceof Float32Array) || args[1].length !== 1 || !end || (coords += data.length) > 80000)
        return;
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (let j = 0; j < data.length; ) {
        const field = pathFields[data[j++]!];
        if (!field || j + field[0] > data.length) return;
        const [n, key] = field;
        for (let k = j; k < j + n; k += 2) {
          const x = data[k]!,
            y = height - data[k + 1]!;
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
        result.push(n ? Array.from(data.subarray(j, j + n), unit).join(' ') + ' ' + key : key);
        j += n;
      }
      // Die konvexe Hülle schließt auch Bézierkurven ein. Linienenden
      // und Gehrungen konservativ mit dem bisherigen Höchstwert puffern.
      const pad = end === 'f' || end === 'f*' ? 1 : 1 + stroke * miter;
      if (
        (comparisons += removed.length) > 500000 ||
        removed.some(
          (b) => x0 - pad <= b.x + b.w && x1 + pad >= b.x && y0 - pad <= b.y + b.h && y1 + pad >= b.y,
        )
      )
        return;
      result.push(end);
    } else return;
  }
  if (depth) return;
  return [...result, 'Q'];
}

const textOps = new Set<number>([
  OPS.showText,
  OPS.showSpacedText,
  OPS.nextLineShowText,
  OPS.nextLineSetSpacingShowText,
]);
type Region = { x: number; y: number; w: number; h: number };
async function backdrop(src: PDFPageProxy, areas: Area[], sheet: Sheet, removed: Region[]) {
  const ops = await src.getOperatorList();
  if (!ops.fnArray.some((n) => textOps.has(n))) throw Error('geometry');
  const image = await pixels(src, 2, (i) => !textOps.has(ops.fnArray[i]!));
  const ctx = image.getContext('2d')!;
  // Die Grafik unter entfernten Zeichen und manuell gewählten Flächen ebenfalls löschen.
  const boxes = [
    ...removed,
    ...areas.map((a) => ({
      x: a.x * sheet.width,
      y: a.y * sheet.height,
      w: a.w * sheet.width,
      h: a.h * sheet.height,
    })),
  ];
  const rects = boxes.map(
    (b) =>
      [
        Math.max(0, Math.floor(b.x * 2)),
        Math.max(0, Math.floor(b.y * 2)),
        Math.min(image.width, Math.ceil((b.x + b.w) * 2)),
        Math.min(image.height, Math.ceil((b.y + b.h) * 2)),
      ] as const,
  );
  ctx.fillStyle = 'white';
  for (const [x, y, r, b] of rects) ctx.fillRect(x, y, r - x, b - y);
  sheet.checkPixels = (decoded) => {
    for (const [x, y, r, b] of rects)
      for (let row = y; row < b; row++) {
        const start = (row * image.width + x) * 3;
        for (let pos = start; pos < start + (r - x) * 3; pos++)
          if (decoded[pos] !== 255) throw Error('verify');
      }
  };
  return image;
}
export async function decorate(
  sheet: Sheet,
  src: PDFPageProxy,
  mode: 'paths' | 'mixed',
  areas: Area[],
  removed: Region[] = [],
  reserve?: () => void,
) {
  sheet.boxes = [];
  if (mode === 'paths' && !areas.length) {
    const ops = await graphics(src, removed);
    if (ops) {
      sheet.artwork = ops;
      return;
    }
    if (!removed.length) throw Error('geometry');
  }
  reserve?.();
  sheet.backdrop = await backdrop(src, areas, sheet, removed);
}
export async function reconstruct(src: PDFPageProxy, page: Page) {
  const g = page.geometry!;
  if (page.scan || g.rows.some((r) => r.uncertain) || g.width * g.height * 4 > 8000000) return;
  if (g.rows.some((r) => r.angle)) {
    if (g.rows.some((r) => (r.angle ?? 0) % 90)) await measureRows(src, page);
    return;
  }
  // Beide Vergleichsbilder mit exakt demselben, unveränderten Renderpfad erzeugen.
  const original = await pixels(src, 2);
  for (const mode of ['paths', 'mixed'] as const) {
    const sheet = plan(page, []);
    try {
      await decorate(sheet, src, mode, []);
      const probe = openPdf(makePdf([sheet]));
      try {
        const pdf = await probe.promise;
        if (equalPixels(original, await pixels(await pdf.getPage(1), 2))) return mode;
      } finally {
        await probe.destroy();
      }
    } catch {
      /* Die Seite bleibt bis zum erfolgreichen Bildvergleich im bisherigen Ausgabemodus. */
    }
  }
  await measureRows(src, page);
}
async function measureRows(src: PDFPageProxy, page: Page) {
  const { result } = await paintedPage(src, page);
  const g = page.geometry!;
  if (!result) {
    for (const row of g.rows) if ((row.angle ?? 0) % 90) row.uncertain = true;
    return;
  }
  result.advances.forEach((v, i) => {
    if (v) g.rows[i]!.advances = v;
  });
}

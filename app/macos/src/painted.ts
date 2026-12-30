import { OPS, type PDFPageProxy } from 'pdfjs-dist';
import type { Mark } from './core';
import type { Page } from '../../pro/src/types';
import { pixels } from '../../pro/src/pdf';

// PDF.js kann mehrere Tj/TJ-Läufe zu einer Zeile verbinden und dabei Leerzeichen
// ergänzen. Nur die tatsächlich gezeichneten Zeichen liefern dann sichere Grenzen.
type Draw = { char: string; x: number; y: number; width: number; index: number };
type Glyph = { unicode: string; fontChar: string; isInFont: boolean };
const compact = (s: string) => s.normalize('NFKC').replace(/\s/gu, '');

export async function paintedPage(src: PDFPageProxy, page: Page) {
  const ops = await src.getOperatorList();
  const glyphs: Glyph[] = [];
  for (const [i, op] of ops.fnArray.entries()) {
    if (op !== OPS.showText) continue;
    for (const g of ops.argsArray[i][0]) {
      if (typeof g === 'number') continue;
      if (glyphs.length >= 150000) throw Error('resources');
      glyphs.push(g);
    }
  }
  const draws: Draw[] = [];
  const canvas = await pixels(src, 2, undefined, (ctx) => {
    const paint = ctx.fillText.bind(ctx);
    ctx.fillText = (char, x, y, maxWidth) => {
      if (draws.length >= 150000) throw Error('resources');
      const matrix = ctx.getTransform(),
        point = matrix.transformPoint({ x, y });
      draws.push({
        char,
        x: point.x / 2,
        y: point.y / 2,
        index: draws.length,
        width: (ctx.measureText(char).width * Math.hypot(matrix.a, matrix.b)) / 2,
      });
      paint(char, x, y, maxWidth);
    };
  });
  const result = matchRows(page, glyphs, draws);
  return { canvas, result, draws };
}

function matchRows(page: Page, glyphs: Glyph[], draws: Draw[]) {
  // Manche eingebetteten Schriften haben kein malbares Leerzeichen.
  const painted: (Draw | undefined)[] = [];
  let pos = 0,
    text = '';
  for (const g of glyphs) {
    if (typeof g.unicode !== 'string' || typeof g.fontChar !== 'string') return;
    const value = compact(g.unicode);
    if (!value && draws[pos]?.char !== g.fontChar) continue;
    // Ein fehlendes Schriftzeichen kann in der Textebene stehen, obwohl
    // PDF.js dafür keinen Malbefehl ausführt. Den Textoffset beibehalten.
    const draw = draws[pos]?.char === g.fontChar ? draws[pos++] : undefined;
    if ((!draw && g.isInFont !== false) || text.length + value.length > 60000) return;
    text += value;
    for (let j = 0; j < value.length; j++) painted.push(draw);
  }
  if (pos !== draws.length || text !== compact(page.lines.join(''))) return;
  const rows = page.geometry!.rows;
  const advances: (number[] | undefined)[] = [];
  const indices = new Map<number, number>();
  let offset = 0,
    base = 0;
  for (const [i, line] of page.lines.entries()) {
    const row = rows[i]!;
    const total = row.displayWidth!;
    const rad = ((row.angle || 0) * Math.PI) / 180;
    const cos = Math.cos(rad),
      sin = Math.sin(rad);
    const widths = [0];
    let last = 0,
      end = 0;
    for (let j = 0; j < line.length; j++) {
      const length = compact(line[j]!).length;
      if (!length) continue;
      const draw = painted[offset];
      if (draw !== painted[offset + length - 1]) return;
      const continuation = draw && draw === painted[offset - 1];
      offset += length;
      if (!draw) continue;
      if (continuation && !j) return;
      indices.set(base + j, draw.index);
      const dx = draw.x - row.x,
        dy = draw.y - row.y;
      const x = dx * cos + dy * sin;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(draw.width) ||
        Math.abs(dy * cos - dx * sin) > 0.3 ||
        x < -0.3 ||
        x >= total + 0.3 ||
        (j === 0 && Math.abs(x) > 0.3)
      )
        return;
      if (j > last) {
        widths[last] = Math.min(end, x);
        for (let k = last + 1; k < j; k++)
          widths[k] = widths[last]! + ((x - widths[last]!) * (k - last)) / (j - last);
      }
      widths[j] = Math.max(0, x);
      last = j + 1;
      end = x + draw.width;
    }
    base += line.length + 1;
    if (!last) {
      advances.push(undefined);
      continue;
    }
    if (last < line.length) {
      widths[last] = Math.min(total, end);
      for (let j = last + 1; j < line.length; j++)
        widths[j] = widths[last]! + ((total - widths[last]!) * (j - last)) / (line.length - last);
    }
    widths[line.length] = total;
    if (widths.some((v, j) => !Number.isFinite(v) || (j && v < widths[j - 1]!))) return;
    advances.push(widths);
  }
  if (offset !== painted.length) return;
  return { advances, indices };
}

// Dieselbe Seite nochmals ohne die ausgewählten Zeichen zeichnen. Damit sind
// auch überstehende Serifen, Akzente und Unterlängen im Bild wirklich entfernt.
export async function cleanPage(src: PDFPageProxy, page: Page, marks: Mark[]) {
  const { canvas, result, draws } = await paintedPage(src, page);
  if (!result) {
    // Bei Pfadschriften und Transparenzgruppen kann Text außerhalb des
    // beobachteten Canvas erscheinen. Eine Rechteckmaske allein genügt nie.
    if (marks.some((m) => m.mode !== 'keep') || page.geometry!.rows.some((r) => (r.angle ?? 0) % 90))
      throw Error('geometry');
    return { canvas, page };
  }
  const geometry = page.geometry!;
  const rows = geometry.rows.map((r, i) => ({ ...r, advances: result.advances[i] ?? r.advances }));
  const mapped = { ...page, geometry: { ...geometry, rows } };
  const omit = new Set<number>();
  for (const mark of marks) {
    if (mark.mode === 'keep') continue;
    // Eine Ligatur wie „fi“ lässt sich nur als ganzes Zeichen entfernen.
    for (const boundary of [mark.start, mark.end]) {
      const index = result.indices.get(boundary);
      if (index !== undefined && result.indices.get(boundary - 1) === index) throw Error('geometry');
    }
    for (let j = mark.start; j < mark.end; j++) {
      const index = result.indices.get(j);
      if (index === undefined && compact(mark.text[j - mark.start]!)) throw Error('geometry');
      if (index !== undefined) omit.add(index);
    }
  }
  if (!omit.size) return { canvas, page: mapped };
  const { width, height } = canvas;
  const allowed = new Uint8Array(width * height);
  let index = 0,
    area = 0;
  const clean = await pixels(src, 2, undefined, (ctx) => {
    const paint = ctx.fillText.bind(ctx);
    ctx.fillText = (char, x, y, maxWidth) => {
      const expected = draws[index];
      const matrix = ctx.getTransform();
      const point = matrix.transformPoint({ x, y });
      if (!expected || expected.char !== char || point.x !== expected.x * 2 || point.y !== expected.y * 2)
        throw Error('geometry');
      if (!omit.has(index++)) return paint(char, x, y, maxWidth);
      // Nur im tatsächlichen Zeichenumriss einschließlich Kantenglättung
      // darf sich das zweite Bild vom Original unterscheiden.
      const m = ctx.measureText(char);
      const corners = [x - m.actualBoundingBoxLeft, x + m.actualBoundingBoxRight].flatMap((a) =>
        [y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent].map((b) =>
          matrix.transformPoint({ x: a, y: b }),
        ),
      );
      const xs = corners.map((p) => p.x),
        ys = corners.map((p) => p.y);
      const left = Math.max(0, Math.floor(Math.min(...xs)) - 1);
      const right = Math.min(width, Math.ceil(Math.max(...xs)) + 1);
      const top = Math.max(0, Math.floor(Math.min(...ys)) - 1);
      const bottom = Math.min(height, Math.ceil(Math.max(...ys)) + 1);
      if (!(right > left && bottom > top)) throw Error('geometry');
      area += (right - left) * (bottom - top);
      if (area > 32_000_000) throw Error('resources');
      for (let r = top; r < bottom; r++) allowed.fill(1, r * width + left, r * width + right);
    };
  });
  if (index !== draws.length) throw Error('geometry');
  const rgb = (c: HTMLCanvasElement) =>
    new Uint32Array(c.getContext('2d')!.getImageData(0, 0, width, height).data.buffer);
  const before = rgb(canvas),
    after = rgb(clean);
  for (let i = 0; i < allowed.length; i++) if (!allowed[i] && before[i] !== after[i]) throw Error('verify');
  return { canvas: clean, page: mapped };
}

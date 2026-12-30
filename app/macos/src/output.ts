import { cleanPage } from './painted';
import { decorate } from './artwork';
import { readWord } from './word-input';
export { readWord };
import { writeDocx } from '../../../src/docx/write';
import { sectionImages, type WordDocument, type WordRun } from '../../../src/docx/types';
import { verifyDocx } from '../../../src/export/verify-docx';
import type { GraphicChoices } from '../../../src/graphics/review';
import { openPdf, pixels, makePdf, verifyPdf } from '../../pro/src/pdf';
import { fitAlias, widthOf, expectedLines, plan, type Sheet } from '../../pro/src/layout';
import { digest } from '../../pro/src/files';
import type { Page, Row } from '../../pro/src/types';
import { outputMarks, pageText, key, type Entry, type Mask, type Mark, type Span } from './core';

export type Rect = { x: number; y: number; w: number; h: number };
export const intersect = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function width(r: Row, text: string, index: number) {
  return (
    r.advances?.[index] ??
    (widthOf(text.slice(0, index), r.font, r.size) * (r.displayWidth ?? widthOf(text, r.font, r.size))) /
      Math.max(0.001, widthOf(text, r.font, r.size))
  );
}
export function lineRect(r: Row, line: string, start = 0, end = line.length) {
  const a = width(r, line, start),
    b = width(r, line, end),
    s = r.size;
  if (r.angle && r.angle % 90) {
    const radians = (r.angle * Math.PI) / 180;
    const sin = Math.sin(radians),
      cos = Math.cos(radians);
    const corners = [a, b].flatMap((u) =>
      [-s * 0.89, s * 0.25].map((v) => ({
        x: r.x + u * cos - v * sin,
        y: r.y + u * sin + v * cos,
      })),
    );
    const xs = corners.map((p) => p.x),
      ys = corners.map((p) => p.y);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  switch (r.angle) {
    case 90:
      return { x: r.x - s * 0.25, y: r.y + a, w: s * 1.14, h: b - a };
    case 180:
      return { x: r.x - b, y: r.y - s * 0.25, w: b - a, h: s * 1.14 };
    case 270:
      return { x: r.x - s * 0.89, y: r.y - b, w: s * 1.14, h: b - a };
    default:
      return { x: r.x + a, y: r.y - s * 0.89, w: b - a, h: s * 1.14 };
  }
}
export function segments(pg: Page, span: Span) {
  let offset = 0;
  return pg.lines.flatMap((line, i) => {
    const a = Math.max(0, span.start - offset),
      b = Math.min(line.length, span.end - offset),
      row = pg.geometry!.rows[i]!;
    offset += line.length + 1;
    return a < b ? [{ box: lineRect(row, line, a, b), line, row, a, b }] : [];
  });
}
export function pdfKeys(pg: Page, mask: Mask) {
  const { width: w, height: h, rows } = pg.geometry!;
  const box = { x: mask.x * w, y: mask.y * h, w: mask.w * w, h: mask.h * h };
  let offset = 0;
  return pg.lines.flatMap((line, i) => {
    const row = rows[i]!,
      base = offset;
    offset += line.length + 1;
    // Ein schräger Lauf kann außerhalb seiner achsenparallelen Näherung liegen.
    if (row.uncertain) throw Error('geometry');
    if (!intersect(lineRect(row, line), box)) return [];
    if (!row.advances && Math.abs((row.displayWidth ?? 0) - widthOf(line, row.font, row.size)) > 0.25)
      throw Error('geometry');
    let first = -1,
      last = -1;
    if (line.length > 3000) throw Error('geometry');
    for (let j = 0; j < line.length; j++)
      if (intersect(lineRect(row, line, j, j + 1), box)) {
        if (first < 0) first = j;
        last = j;
      }
    if (first < 0 || !line.slice(first, last + 1).trim()) return [];
    if (/[\uDC00-\uDFFF]/.test(line[first]!)) first--;
    if (/[\uD800-\uDBFF]/.test(line[last]!)) last++;
    return [key({ page: mask.page, start: base + first, end: base + last + 1 })];
  });
}
function rasterSheet(pg: Page, source: HTMLCanvasElement, marks: Mark[], areas: Mask[]): Sheet {
  const { width: w, height: h } = pg.geometry!;
  if (pg.geometry!.rows.some((r) => r.uncertain)) throw Error('geometry');
  const masks = marks
    .filter((m) => m.mode !== 'keep')
    .flatMap((m) => {
      const parts = segments(pg, m).filter(({ line, a, b }) => !!line.slice(a, b).trim());
      if (!parts.length) throw Error('geometry');
      const widest = parts.reduce((one, two) => (one.box.w >= two.box.w ? one : two));
      return parts.map((part) => {
        const { box, row, line, a, b } = part;
        if (
          !row.advances &&
          (a || b !== line.length) &&
          Math.abs(row.displayWidth! - widthOf(line, row.font, row.size)) > 0.25
        )
          throw Error('geometry');
        const label = m.mode === 'alias' && part === widest ? '[' + m.entity.alias + ']' : '';
        if (
          ![box.x, box.y, box.w, box.h].every(Number.isFinite) ||
          box.w <= 0 ||
          box.h <= 0 ||
          box.x < 0 ||
          box.y < 0 ||
          box.x + box.w > w + 0.1 ||
          box.y + box.h > h + 0.1
        )
          throw Error('geometry');
        return { box, label, size: row.size };
      });
    });
  function raster() {
    const out = document.createElement('canvas');
    out.width = source.width;
    out.height = source.height;
    const ctx = out.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0);
    const fill = (b: Rect, pad = 0) => {
      const x = Math.floor(b.x * 2 - pad),
        y = Math.floor(b.y * 2 - pad);
      ctx.fillRect(x, y, Math.ceil((b.x + b.w) * 2 + pad) - x, Math.ceil((b.y + b.h) * 2 + pad) - y);
    };
    for (const { box, label } of masks) {
      ctx.fillStyle = label ? 'white' : 'black';
      fill(box, 1);
    }
    ctx.fillStyle = 'black';
    for (const a of areas) fill({ x: a.x * w, y: a.y * h, w: a.w * w, h: a.h * h });
    return out;
  }
  // Zusätzlich zur Paketprüfung jedes unveränderte Pixel gegen den Eingang abgleichen.
  function checkPixels(decoded: Uint8Array) {
    const { width, height } = source;
    const sourceBytes = source.getContext('2d')!.getImageData(0, 0, width, height).data;
    const changes = new Uint8Array(width * height);
    function cover(box: Rect, kind: number, pad: number) {
      const x0 = Math.max(0, Math.floor(box.x * 2) - pad),
        x1 = Math.min(width, Math.ceil((box.x + box.w) * 2) + pad);
      const y0 = Math.max(0, Math.floor(box.y * 2) - pad),
        y1 = Math.min(height, Math.ceil((box.y + box.h) * 2) + pad);
      for (let y = y0; y < y1; y++) changes.fill(kind, y * width + x0, y * width + x1);
    }
    for (const { box, label } of masks) cover(box, label ? 2 : 1, 1);
    for (const a of areas) cover({ x: a.x * w, y: a.y * h, w: a.w * w, h: a.h * h }, 1, 0);
    for (let i = 0; i < changes.length; i++) {
      const fill = changes[i] === 2 ? 255 : 0;
      for (let c = 0; c < 3; c++)
        if (decoded[i * 3 + c] !== (changes[i] ? fill : sourceBytes[i * 4 + c])) throw Error('verify');
    }
  }
  const ink = masks.flatMap(({ box, label, size }) =>
    label ? fitAlias(label, box.x, box.y + box.h * 0.76, box.w, Math.min(box.h, size)) : [],
  );
  const base = { width: w, height: h, letter: false, ink, boxes: [], checkPixels };
  return ink.length ? { ...base, scan: false, backdrop: raster() } : { ...base, scan: true, raster };
}
async function pdf(d: Entry, marks: Mark[], raster: boolean, check: (bytes: Uint8Array) => void) {
  const complex = d.pages.some((p) => !p.vector);
  if (complex && !raster) throw Error('raster');
  const task = complex || d.areas.length || d.pages.some((p) => p.decoration) ? openPdf(d.raw) : null;
  try {
    const source = await task?.promise,
      sheets: Sheet[] = [],
      expected: string[][] = [];
    let budget = 0;
    for (const [i, page] of d.pages.entries()) {
      const local = marks.filter((m) => m.page === i),
        areas = d.areas.filter((a) => a.page === i);
      if (page.vector) {
        const sheet = plan(page, local, areas);
        if (page.decoration || (areas.length && page.geometry?.boxes?.length)) {
          await decorate(
            sheet,
            await source!.getPage(i + 1),
            page.decoration ?? 'mixed',
            areas,
            local.filter((m) => m.mode !== 'keep').flatMap((m) => segments(page, m).map((s) => s.box)),
            () => {
              budget += Math.ceil(sheet.width * 2) * Math.ceil(sheet.height * 2);
              if (budget > 32000000) throw Error('resources');
            },
          );
        }
        sheets.push(sheet);
        expected.push(expectedLines(page, local));
      } else {
        budget += page.geometry!.width * page.geometry!.height * 4;
        if (budget > 32000000) throw Error('resources');
        const clean = await cleanPage(await source!.getPage(i + 1), page, local);
        sheets.push(rasterSheet(clean.page, clean.canvas, local, areas));
        expected.push(local.filter((m) => m.mode === 'alias').map((m) => '[' + m.entity.alias + ']'));
      }
    }
    const bytes = makePdf(sheets);
    check(bytes);
    await verifyPdf(bytes, sheets, expected);
    return bytes;
  } finally {
    await task?.destroy();
  }
}
export async function renderPage(bytes: Uint8Array, num: number) {
  const task = openPdf(bytes);
  try {
    const pdf = await task.promise,
      page = await pdf.getPage(num + 1);
    const view = page.getViewport({ scale: 1 });
    return (await pixels(page, Math.min(1.6, Math.sqrt(7700000 / (view.width * view.height))))).toDataURL();
  } finally {
    await task.destroy();
  }
}

// Ausgehend von den echten Runs nur betroffene Zeichen ersetzen. Bilder bleiben pro Verwendung adressierbar.
function replaceRuns(runs: WordRun[], offset: number, marks: Mark[]) {
  const out: WordRun[] = [];
  let pos = offset;
  for (const r of runs) {
    const end = pos + r.text.length;
    let from = pos;
    for (const m of marks) {
      if (m.end <= pos || m.start >= end) continue;
      if (r.image || r.field || r.pageBreak || r.reference) throw Error('structure');
      if (m.start > from) out.push({ ...r, text: r.text.slice(from - pos, m.start - pos) });
      if (m.start >= pos) out.push({ ...r, text: m.mode === 'alias' ? '[' + m.entity.alias + ']' : '████' });
      // Ein expliziter Word-Zeilenumbruch innerhalb der Auswahl gehört zum Layout.
      const breaks = r.text.slice(Math.max(m.start - pos, 0), Math.min(m.end, end) - pos).match(/\n/g);
      if (breaks) out.push({ ...r, text: breaks.join('') });
      from = Math.min(end, m.end);
    }
    if (from < end) out.push({ ...r, text: r.text.slice(from - pos) });
    pos = end;
  }
  return out;
}
function transformed(original: WordDocument, d: Entry, marks: Mark[]) {
  const choices: GraphicChoices = {};
  const sections = original.sections.map((s, i) => {
    if (s.text !== pageText(d, i)) throw Error('structure');
    const local = marks.filter((m) => m.page === i && m.mode !== 'keep');
    const expected = expectedLines(d.pages[i]!, local, true).join('\n');
    // Sobald ein Listenpräfix betroffen ist, die ganze Folge mit ihren sichtbaren
    // Nummern ausschreiben. Sonst nummeriert Word die folgenden Punkte neu.
    const literal = new Set(
      s.blocks.flatMap((b) =>
        b.numbering && local.some((m) => m.start < b.offset + b.numbering!.prefix.length && m.end > b.offset)
          ? [b.numbering.id]
          : [],
      ),
    );
    let offset = 0;
    const blocks = s.blocks.map((b) => {
      const list = local.filter((m) => m.start < b.offset + b.text.length && m.end > b.offset);
      const numbering = b.numbering && !literal.has(b.numbering.id) ? b.numbering : undefined;
      const runs = replaceRuns(b.runs, b.offset, list);
      const text = runs.map((r) => r.text).join('');
      const next = { ...b, runs, text, offset, numbering };
      offset += text.length + 1;
      return next;
    });
    if (blocks.map((b) => b.text).join('\n') !== expected) throw Error('structure');
    for (const img of sectionImages(s)) {
      const boxes = d.areas
        .filter((m) => m.page === i && m.image === img.id)
        .map((a) => a.crop ?? a)
        .map((a) => ({
          x0: a.x * img.width,
          y0: a.y * img.height,
          x1: Math.min(img.width, (a.x + a.w) * img.width),
          y1: Math.min(img.height, (a.y + a.h) * img.height),
        }));
      choices[img.id] = boxes.length ? { mode: 'partial', boxes } : { mode: 'keep', boxes: [] };
    }
    for (const a of d.areas.filter((m) => m.page === i)) {
      if ((a.image && !sectionImages(s).some((img) => img.id === a.image)) || (!a.image && !a.keys.length))
        throw Error('structure');
    }
    return { ...s, blocks, text: expected };
  });
  return { model: { ...original, sections }, choices };
}
export async function produce(d: Entry, raster: boolean, check: (bytes: Uint8Array) => void = () => {}) {
  if ((await digest(d.raw)) !== d.hash) throw Error('source');
  const marks = outputMarks(d);
  if (d.format === 'PDF') return pdf(d, marks, raster, check);
  const original = await readWord(d.raw);
  const { model, choices } = transformed(original, d, marks);
  const bytes = await writeDocx(model, [], AbortSignal.timeout(30000), choices);
  check(bytes);
  await verifyDocx(bytes, model, [], AbortSignal.timeout(30000), choices);
  const reopened = await readWord(bytes);
  const sections = new Map(reopened.sections.map((s) => [s.id, s]));
  if (
    sections.size !== reopened.sections.length ||
    reopened.sections.length !== model.sections.length ||
    // ZIP-Reihenfolge ist frei. Kopf/Fuß-Varianten und Noten besitzen eindeutige IDs.
    model.sections.some((s) => {
      const actual = sections.get(s.id);
      return !actual || actual.kind !== s.kind || actual.text !== s.text;
    })
  )
    throw Error('structure');
  return bytes;
}

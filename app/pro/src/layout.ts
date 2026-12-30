import { desktop } from './desktop';
import { pieces } from './recognition';
import type { Area, Font, GraphicRect, Hit, Page, Row } from './types';
export interface Ink extends Row {
  scaleX?: number;
  kind: 'text' | 'bar';
  text: string;
  width: number;
}
export interface Sheet {
  artwork?: string[];
  backdrop?: HTMLCanvasElement;
  raster?: () => HTMLCanvasElement;
  checkPixels?: (decoded: Uint8Array) => void;
  width: number;
  height: number;
  letter: boolean;
  scan: boolean;
  ink: Ink[];
  boxes: GraphicRect[];
}
export const fonts: Font[] = ['Courier', 'Courier-Bold', 'Helvetica', 'Times-Roman'];
if (desktop)
  fonts.push(
    'Helvetica-Bold',
    'Helvetica-Oblique',
    'Helvetica-BoldOblique',
    'Times-Bold',
    'Times-Italic',
    'Times-BoldItalic',
    'Courier-Oblique',
    'Courier-BoldOblique',
  );
export const cssFont = (f: Font) =>
  f.startsWith('Helvetica') ? 'Arial' : f.startsWith('Times-') ? 'Times New Roman' : 'Courier New';
let ruler: CanvasRenderingContext2D | null = null;
export function widthOf(value: string, font: Font, size: number) {
  if (font.startsWith('Courier')) return [...value].length * size * 0.6;
  ruler ??= document.createElement('canvas').getContext('2d')!;
  if (desktop) ruler.fontKerning = 'none';
  ruler.font =
    (/Bold/.test(font) ? 'bold ' : '') +
    (/Italic|Oblique/.test(font) ? 'italic ' : '') +
    size +
    'px "' +
    cssFont(font) +
    '"';
  return ruler.measureText(value).width;
}
// Kurze Felder bleiben als vergrößerbarer Vektortext lesbar. Den vollständigen
// Platzhalter in der vorhandenen Fläche setzen, ohne Nachbartext zu verschieben.
export function fitAlias(label: string, x: number, baseline: number, width: number, height: number): Ink[] {
  const split = label.lastIndexOf(' ');
  const lines =
    width < label.length * 2.2 && split > 0 && height >= 7
      ? [label.slice(0, split), label.slice(split + 1)]
      : [label];
  const size = Math.min(
    height / lines.length,
    Math.max(5, width / (0.6 * Math.max(...lines.map((s) => s.length)))),
  );
  if (!(size >= 2 && width > 0)) throw Error('alias-fit');
  return lines.map((text, i) => {
    const scaleX = Math.min(1, width / widthOf(text, 'Courier-Bold', size));
    if (scaleX < 0.05) throw Error('alias-fit');
    return {
      kind: 'text',
      text,
      x,
      y: baseline - (lines.length - 1 - i) * size,
      font: 'Courier-Bold',
      width,
      size,
      scaleX,
    };
  });
}
export function geometry(page: Page, i: number): Row {
  if (page.geometry) return page.geometry.rows[i]!;
  return {
    x: 48,
    y: i === 0 ? 83 : i === 1 ? 101 : i === 2 ? 161 : i === 3 ? 184 : 200 + (i - 4) * 19,
    size: i === 0 ? 18 : i === 1 ? 8 : i === 2 ? 23 : i === 3 ? 9 : 11,
    font: i === 0 || i === 2 ? 'Courier-Bold' : 'Courier',
  };
}
export function plan(page: Page, hits: Hit[], areas: Area[] = []): Sheet {
  const spans = pieces(page.lines.join('\n'), hits),
    ink: Ink[] = [];
  const pageWidth = page.geometry?.width ?? 595;
  let offset = 0;
  for (const [i, line] of page.lines.entries()) {
    const row = geometry(page, i),
      end = offset + line.length;
    // U2: Platzhalter in natürlicher Breite; der Rest der Zeile rückt nach (keine Lücke).
    const build = (reflow: boolean) => {
      const out: Ink[] = [];
      let shift = 0;
      for (const s of spans) {
        const a = Math.max(offset, s.start),
          b = Math.min(end, s.end);
        if (a >= b) continue;
        const local = a - offset,
          part = line.slice(local, b - offset),
          x = row.x + (row.advances?.[local] ?? widthOf(line.slice(0, local), row.font, row.size)) + shift,
          // Kumulierte Breite: kein Versatz durch Unterschneidung an Schnittkanten (Endprüfung „kein Text unter Balken“).
          width =
            (row.advances?.[b - offset] ?? widthOf(line.slice(0, b - offset), row.font, row.size)) -
            (row.advances?.[local] ?? widthOf(line.slice(0, local), row.font, row.size));
        if (s.mode === 'plain') {
          out.push({ ...row, x, width, kind: 'text', text: part });
          continue;
        }
        if (s.mode === 'redact') {
          out.push({ ...row, x, width, kind: 'bar', text: '' });
          continue;
        }
        if (a !== s.start) {
          if (reflow) shift -= width;
          continue;
        }
        const natural = widthOf(s.label, 'Courier-Bold', row.size);
        if (reflow) {
          out.push({
            ...row,
            x,
            width: natural,
            font: 'Courier-Bold',
            color: undefined,
            kind: 'text',
            text: s.label,
          });
          shift += natural - width;
          continue;
        }
        const size = Math.min(row.size, width / Math.max(1, widthOf(s.label, 'Courier-Bold', 1)));
        if (desktop && size < 5) {
          out.push(...fitAlias(s.label, x, row.y, width, row.size));
          continue;
        }
        if (size < 2) throw Error('alias-fit');
        out.push({
          ...row,
          x,
          width,
          size,
          font: 'Courier-Bold',
          color: undefined,
          kind: 'text',
          text: s.label,
        });
      }
      return out;
    };
    // M3: Zeilen, die ein gezeichneter Bereich schneidet, rücken nicht nach (sonst glitte Text unter den Balken).
    const H = page.geometry?.height ?? 740,
      crossed = areas.some(
        (a) => row.y + row.size * 0.2 > a.y * H && row.y - row.size * 0.8 < (a.y + a.h) * H,
      );
    let parts = build(!desktop && !crossed);
    // ponytail: passt die nachgerückte Zeile nicht auf die Seite, gilt die frühere Einpassung in die Originalbreite.
    if (!crossed && parts.some((k) => k.x + k.width > pageWidth - 12)) parts = build(false);
    ink.push(...parts);
    offset = end + 1;
  }
  const height = page.geometry?.height ?? 740;
  for (const a of areas)
    ink.push({
      kind: 'bar',
      text: '',
      font: 'Courier',
      x: a.x * pageWidth,
      width: a.w * pageWidth,
      size: a.h * height,
      y: a.y * height + 0.8 * a.h * height,
    });
  return {
    width: pageWidth,
    height,
    letter: !page.geometry,
    scan: page.scan,
    ink,
    boxes: page.geometry?.boxes ?? [],
  };
}
export function expectedLines(page: Page, hits: Hit[], word = false): string[] {
  // Eigenständige Zeichenprojektion für die Nachprüfung, auch bei Überlappungen.
  const text = page.lines.join('\n');
  const active = hits.filter((h) => h.mode !== 'keep');
  let cursor = 0,
    result = '';
  while (cursor < text.length) {
    const start = cursor,
      cover = active.filter((h) => h.start === start);
    if (!cover.length) {
      result += text[cursor++];
      continue;
    }
    let end = Math.max(...cover.map((h) => h.end));
    for (;;) {
      const next = Math.max(end, ...active.filter((h) => h.start < end && h.end > start).map((h) => h.end));
      if (next === end) break;
      end = next;
    }
    const all = active.filter((h) => h.start < end && h.end > start);
    const anchor = all.find(
      (h) => h.start === start && h.end === end && h.sources.some((s) => s === 'library' || s === 'manual'),
    );
    const alias =
      all.every((h) => h.mode === 'alias') && (new Set(all.map((h) => h.entity.id)).size === 1 || anchor);
    result += alias ? '[' + (anchor ?? all[0]!).entity.alias + ']' : word ? '████' : '';
    result += '\n'.repeat(text.slice(start, end).split('\n').length - 1);
    cursor = end;
  }
  return result.split('\n');
}
export function drawSheet(sheet: Sheet) {
  if (desktop && sheet.raster) return sheet.raster();
  const c = document.createElement('canvas');
  c.width = sheet.width * 2;
  c.height = sheet.height * 2;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.scale(2, 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = '#171717';
  if (sheet.letter) {
    ctx.fillRect(48, 48, 28, 4);
    ctx.fillRect(48, 55, 19, 3);
    ctx.fillRect(48, 115, 499, 1);
  }
  for (const part of sheet.ink) {
    if (part.kind === 'bar') {
      ctx.fillRect(part.x, part.y - part.size * 0.8, part.width, part.size);
      continue;
    }
    ctx.font = (part.font === 'Courier-Bold' ? 'bold ' : '') + part.size + 'px "' + cssFont(part.font) + '"';
    ctx.fillText(part.text, part.x, part.y);
  }
  return c;
}
export function bitmap(sheet: Sheet) {
  const c = sheet.backdrop ?? drawSheet(sheet),
    ctx = c.getContext('2d')!;
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data,
    rgb = new Uint8Array(c.width * c.height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i]!;
    rgb[j++] = rgba[i + 1]!;
    rgb[j++] = rgba[i + 2]!;
  }
  return { width: c.width, height: c.height, rgb };
}

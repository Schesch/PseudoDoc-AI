import * as pdfjs from 'pdfjs-dist';
// @ts-expect-error PDF.js veröffentlicht für den bereits gebündelten Worker kein TS-Modul.
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs';
import { zlibSync, unzlibSync } from 'fflate';
import { bitmap, fonts, type Sheet } from './layout';
Object.assign(globalThis, { pdfjsWorker: { WorkerMessageHandler } });
const fontResources =
  '/Font << ' + fonts.map((_, i) => '/F' + (i + 1) + ' ' + (i + 3) + ' 0 R').join(' ') + ' >>';
function textColor(color?: string) {
  if (!color) return '';
  if (!/^#[a-f0-9]{6}$/i.test(color)) throw Error('font');
  return 'q ' + [1, 3, 5].map((i) => number(parseInt(color.slice(i, i + 2), 16) / 255)).join(' ') + ' rg ';
}
const enc = new TextEncoder();
const win = new TextDecoder('windows-1252');
const code = new Map(Array.from({ length: 256 }, (_, i) => [win.decode(new Uint8Array([i])), i]));
const digits = '0123456789ABCDEF';
function hex(bytes: Uint8Array) {
  const chars = new Uint8Array(bytes.length * 2);
  for (const [i, byte] of bytes.entries()) {
    chars[2 * i] = digits.charCodeAt(byte >> 4);
    chars[2 * i + 1] = digits.charCodeAt(byte & 15);
  }
  return new TextDecoder().decode(chars);
}
// Der Aufrufer prüft vorab, dass ausschließlich 0–9 und A–F vorkommen.
function unhex(text: string) {
  insist(text.length % 2 === 0);
  const bytes = new Uint8Array(text.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    const hi = text.charCodeAt(2 * i),
      lo = text.charCodeAt(2 * i + 1);
    bytes[i] = ((hi < 65 ? hi - 48 : hi - 55) << 4) + (lo < 65 ? lo - 48 : lo - 55);
  }
  return bytes;
}
const number = (n: number) => {
  if (!Number.isFinite(n) || Math.abs(n) > 20000) throw Error('geometry');
  return String(Number(n.toFixed(4)));
};
function encodeText(s: string) {
  return hex(
    Uint8Array.from([...s], (c) => {
      const v = code.get(c);
      if (v === undefined || v < 32) throw Error('font');
      return v;
    }),
  );
}
const stream = (s: string) => '<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream';
export function makePdf(sheets: Sheet[]): Uint8Array {
  const objects = [
      '',
      '',
      ...fonts.map(
        (f) => '<< /Type /Font /Subtype /Type1 /BaseFont /' + f + ' /Encoding /WinAnsiEncoding >>',
      ),
    ],
    pages: number[] = [];
  const add = (s: string) => objects.push(s);
  for (const sheet of sheets) {
    const { width: w, height: h } = sheet;
    let image = 0,
      commands = '';
    if (sheet.scan || sheet.backdrop) {
      const b = bitmap(sheet),
        data = hex(zlibSync(b.rgb)) + '>';
      image = add(
        '<< /Type /XObject /Subtype /Image /Width ' +
          b.width +
          ' /Height ' +
          b.height +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /Length ' +
          data.length +
          ' >>\nstream\n' +
          data +
          '\nendstream',
      );
      commands = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q';
    }
    if (!sheet.scan) {
      const ops: string[] = [...(sheet.artwork ?? [])];
      if (sheet.backdrop) ops.unshift(commands);
      if (sheet.letter)
        ops.push(
          '48 ' + (h - 52) + ' 28 4 re f',
          '48 ' + (h - 58) + ' 19 3 re f',
          '48 ' + (h - 116) + ' 499 1 re f',
        );
      for (const box of sheet.boxes) ops.push([box.x, box.y, box.w, box.h].map(number).join(' ') + ' re f');
      for (const ink of sheet.ink) {
        if (ink.kind === 'bar')
          ops.push([ink.x, h - ink.y - ink.size * 0.2, ink.width, ink.size].map(number).join(' ') + ' re f');
        else if (ink.text)
          ops.push(
            textColor(ink.color) +
              'BT /F' +
              (fonts.indexOf(ink.font) + 1) +
              ' ' +
              number(ink.size) +
              ' Tf ' +
              number(ink.scaleX ?? 1) +
              ' 0 0 1 ' +
              number(ink.x) +
              ' ' +
              number(h - ink.y) +
              ' Tm <' +
              encodeText(ink.text) +
              '> Tj ET' +
              (ink.color ? ' Q' : ''),
          );
      }
      commands = ops.join('\n');
    }
    const contents = add(stream(commands)),
      resources =
        (image ? '/XObject << /Im0 ' + image + ' 0 R >>' : '') +
        (sheet.scan ? '' : (image ? ' ' : '') + fontResources);
    pages.push(
      add(
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
          number(w) +
          ' ' +
          number(h) +
          '] /Resources << ' +
          resources +
          ' >> /Contents ' +
          contents +
          ' 0 R >>',
      ),
    );
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] =
    '<< /Type /Pages /Kids [' + pages.map((i) => i + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>';
  let body = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj, i) => {
    offsets.push(body.length);
    body += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  });
  const start = body.length;
  body +=
    'xref\n0 ' +
    offsets.length +
    '\n0000000000 65535 f \n' +
    offsets
      .slice(1)
      .map((n) => String(n).padStart(10, '0') + ' 00000 n \n')
      .join('');
  return enc.encode(
    body + 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n',
  );
}
export function openPdf(bytes: Uint8Array) {
  return pdfjs.getDocument({
    data: bytes.slice(),
    useWasm: false,
    useSystemFonts: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    stopAtErrors: true,
    disableAutoFetch: true,
    verbosity: 0,
    enableXfa: false,
    maxImageSize: 12_000_000,
    canvasMaxAreaInBytes: 32_000_000,
  });
}
export async function pixels(
  page: pdfjs.PDFPageProxy,
  scale = 1,
  operationsFilter?: (index: number) => boolean,
  prepare?: (ctx: CanvasRenderingContext2D) => void,
) {
  const viewport = page.getViewport({ scale });
  if (viewport.width * viewport.height > 8_000_000) throw Error('resources');
  const c = document.createElement('canvas');
  c.width = Math.ceil(viewport.width);
  c.height = Math.ceil(viewport.height);
  prepare?.(c.getContext('2d', { alpha: false, willReadFrequently: true })!);
  await page.render({ canvas: c, viewport, operationsFilter }).promise;
  return c;
}
export function equalPixels(a: HTMLCanvasElement, b: HTMLCanvasElement) {
  if (a.width !== b.width || a.height !== b.height) return false;
  const get = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const one = get(a),
    two = get(b);
  return one.every((v, i) => v === two[i]);
}
function insist(ok: unknown): asserts ok {
  if (!ok) throw Error('pdf-check');
}
const compact = (s: string) => s.replace(/\s/gu, '');
export async function verifyPdf(bytes: Uint8Array, sheets: Sheet[], expected: string[][]) {
  // Die rohe Inventur erfasst auch unsichtbare Anhänge, nachgestellte Bytes und unerreichbare Objekte.
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const ending = raw.match(
    /xref\n0 (\d+)\n(0000000000 65535 f \n(?:\d{10} 00000 n \n)+)trailer\n<< \/Size (\d+) \/Root 1 0 R >>\nstartxref\n(\d+)\n%%EOF\n$/,
  );
  insist(
    ending && ending.index === Number(ending[4]) && ending[1] === ending[3] && raw.startsWith('%PDF-1.4\n'),
  );
  const offsets = ending[2]!
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((s) => Number(s.slice(0, 10)));
  insist(
    offsets[0] === 9 &&
      offsets.length === Number(ending[1]) - 1 &&
      offsets.length ===
        2 + fonts.length + sheets.length * 2 + sheets.filter((s) => s.scan || s.backdrop).length,
  );
  const objects = offsets.map((pos, i) => {
    const s = raw.slice(pos, offsets[i + 1] ?? ending.index),
      head = i + 1 + ' 0 obj\n';
    insist(s.startsWith(head) && s.endsWith('\nendobj\n'));
    return s.slice(head.length, -8);
  });
  insist(objects[0] === '<< /Type /Catalog /Pages 2 0 R >>');
  fonts.forEach((f, i) =>
    insist(
      objects[2 + i] === '<< /Type /Font /Subtype /Type1 /BaseFont /' + f + ' /Encoding /WinAnsiEncoding >>',
    ),
  );
  const kids: number[] = [];
  let cursor = 2 + fonts.length;
  for (const [page, s] of sheets.entries()) {
    // H3: Kein sichtbarer Text darf sich mit einem Schwärzungsbalken überschneiden (Overlay ist keine Entfernung).
    const bars = s.ink.filter((i) => i.kind === 'bar');
    for (const ink of s.ink)
      if (ink.kind === 'text' && ink.text.trim())
        for (const b of bars)
          insist(
            Math.min(ink.x + ink.width, b.x + b.width) - Math.max(ink.x, b.x) <= 0.5 ||
              Math.min(ink.y + ink.size * 0.2, b.y + b.size * 0.2) -
                Math.max(ink.y - ink.size * 0.8, b.y - b.size * 0.8) <=
                0.5,
          );
    insist(
      compact(
        s.ink
          .filter((i) => i.kind === 'text')
          .map((i) => i.text)
          .join(''),
      ) === compact(expected[page]!.join('')),
    );
    let resources = fontResources;
    if (s.scan || s.backdrop) {
      const object = objects[cursor++]!,
        match = object.match(
          /^<< \/Type \/XObject \/Subtype \/Image \/Width (\d+) \/Height (\d+) \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \[\/ASCIIHexDecode \/FlateDecode\] \/Length (\d+) >>\nstream\n([0-9A-F]+)>\nendstream$/,
        );
      insist(match && Number(match[3]) === match[4]!.length + 1);
      const img = bitmap(s);
      insist(Number(match[1]) === img.width && Number(match[2]) === img.height);
      const compressed = unhex(match[4]!),
        decoded = unzlibSync(compressed),
        canonical = zlibSync(decoded);
      insist(canonical.length === compressed.length && canonical.every((v, i) => v === compressed[i]));
      insist(decoded.length === img.rgb.length && decoded.every((v, i) => v === img.rgb[i]));
      s.checkPixels?.(decoded);
      resources = '/XObject << /Im0 ' + cursor + ' 0 R >>' + (s.backdrop ? ' ' + resources : '');
    }
    const object = objects[cursor++]!,
      content = object.match(/^<< \/Length (\d+) >>\nstream\n([\s\S]*)\nendstream$/);
    insist(content && content[2]!.length === Number(content[1]));
    const ops = content[2]!;
    if (s.scan) insist(ops === 'q ' + s.width + ' 0 0 ' + s.height + ' 0 0 cm /Im0 Do Q');
    else {
      const lines = ops ? ops.split('\n') : [],
        texts: string[] = [];
      if (s.backdrop) insist(lines.shift() === 'q ' + s.width + ' 0 0 ' + s.height + ' 0 0 cm /Im0 Do Q');
      if (s.artwork) {
        const paths = lines.splice(0, s.artwork.length);
        insist(
          paths.length === s.artwork.length &&
            paths.every(
              (op, i) =>
                op === s.artwork![i] &&
                /^(?:-?\d+(?:\.\d+)? )*(?:q|Q|cm|m|l|c|h|RG|rg|j|J|M|w|S|s|f\*?|B\*?)$/.test(op),
            ),
        );
      }
      if (s.letter)
        insist(
          lines.splice(0, 3).join('|') ===
            [
              '48 ' + (s.height - 52) + ' 28 4 re f',
              '48 ' + (s.height - 58) + ' 19 3 re f',
              '48 ' + (s.height - 116) + ' 499 1 re f',
            ].join('|'),
        );
      for (const box of s.boxes) {
        const op = lines.shift()?.match(/^(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) re f$/);
        insist(op && [box.x, box.y, box.w, box.h].every((v, i) => Math.abs(v - Number(op[i + 1])) < 0.00006));
      }
      insist(lines.length === s.ink.length);
      for (const [i, op] of lines.entries()) {
        const ink = s.ink[i]!,
          n = '(-?\\d+(?:\\.\\d+)?)',
          same = (a: string, b: number) => Math.abs(Number(a) - b) < 0.00006;
        if (ink.kind === 'bar') {
          const v = op.match(new RegExp('^' + [n, n, n, n].join(' ') + ' re f$'));
          insist(
            v &&
              [ink.x, s.height - ink.y - ink.size * 0.2, ink.width, ink.size].every((k, j) =>
                same(v[j + 1]!, k),
              ),
          );
          continue;
        }
        const tint = textColor(ink.color);
        if (tint) insist(op.startsWith(tint) && op.endsWith(' Q'));
        const v = (tint ? op.slice(tint.length, -2) : op).match(
          new RegExp(
            '^BT /F([1-9][0-9]?) ' + n + ' Tf ' + n + ' 0 0 1 ' + n + ' ' + n + ' Tm <([0-9A-F]+)> Tj ET$',
          ),
        );
        insist(
          v &&
            fonts[Number(v[1]) - 1] === ink.font &&
            same(v[2]!, ink.size) &&
            same(v[3]!, ink.scaleX ?? 1) &&
            Number(v[3]) > 0 &&
            Number(v[3]) <= 1 &&
            same(v[4]!, ink.x) &&
            same(v[5]!, s.height - ink.y) &&
            v[6]!.length % 2 === 0,
        );
        const word = win.decode(unhex(v[6]!));
        insist(word === ink.text);
        texts.push(word);
      }
      insist(compact(texts.join('')) === compact(expected[page]!.join('')));
    }
    const id = cursor + 1;
    insist(
      objects[cursor++] ===
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
          number(s.width) +
          ' ' +
          number(s.height) +
          '] /Resources << ' +
          resources +
          ' >> /Contents ' +
          (id - 1) +
          ' 0 R >>',
    );
    kids.push(id);
  }
  insist(
    objects[1] ===
      '<< /Type /Pages /Kids [' + kids.map((k) => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>',
  );
  const task = openPdf(bytes);
  try {
    const file = await task.promise;
    insist(file.numPages === sheets.length && !(await file.getAttachments()) && !(await file.getJSActions()));
    for (const [i, sheet] of sheets.entries()) {
      const page = await file.getPage(i + 1),
        content = await page.getTextContent();
      const text = content.items.flatMap((item) => ('str' in item ? [item.str] : [])).join('');
      insist(
        compact(text) === (sheet.scan ? '' : compact(expected[i]!.join(''))) &&
          !(await page.getAnnotations()).length,
      );
    }
  } finally {
    await task.destroy();
  }
}

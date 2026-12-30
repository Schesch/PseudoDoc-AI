import { AnnotationType } from 'pdfjs-dist';
import { desktop, SaveError } from './desktop';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { readWord } from '../../macos/src/word-input';
import { readDocx } from '../../../src/docx/read';
import { writeDocx } from '../../../src/docx/write';
import { verifyDocx } from '../../../src/export/verify-docx';
import { sectionImages, type WordDocument } from '../../../src/docx/types';
import { equalPixels, makePdf, openPdf, pixels, verifyPdf } from './pdf';
import { expectedLines, plan, widthOf, fonts } from './layout';
import { pieces } from './recognition';
import { reconstruct } from '../../macos/src/artwork';
import { glyphWidths } from '../../macos/src/glyphs';
import { sourceGraphics } from './graphics';
import { ImportProblem } from './intake';
export { ImportProblem, expandFiles } from './intake';
import { uuid, type Doc, type Font, type Hit, type Page } from './types';

export async function digest(bytes: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
function wordModel(lines: string[]): WordDocument {
  let offset = 0;
  const blocks = lines.map((text, i) => {
    const block = { id: 'p' + i, text, offset, runs: text ? [{ text }] : [], heading: false, list: false };
    offset += text.length + 1;
    return block;
  });
  return {
    removed: [],
    sections: [
      {
        id: 'body',
        kind: 'body',
        blocks,
        text: lines.join('\n'),
        flow: blocks.map((_, block) => ({ kind: 'paragraph', block })),
      },
    ],
  };
}
export async function exportDocument(doc: Doc, hits: Hit[]) {
  if (!doc.attached || !doc.protectedExport || !doc.pages.length) throw Error('blocked');
  if (doc.format === 'DOCX') {
    // Der Prototyp unterstützt eine explizite, absatzgetreue Word-Textfassung.
    const lines = doc.pages.flatMap((p, i) =>
      pieces(
        p.lines.join('\n'),
        hits.filter((h) => h.page === i),
      )
        .map((part) => {
          if (part.mode === 'plain') return part.text;
          const breaks = (part.text.match(/\n/g) ?? []).length;
          return (part.mode === 'redact' ? '████' : part.label) + '\n'.repeat(breaks);
        })
        .join('')
        .split('\n'),
    );
    const model = wordModel(lines),
      signal = new AbortController().signal;
    const bytes = await writeDocx(model, [], signal);
    await verifyDocx(bytes, model, [], signal);
    const reread = await readDocx(bytes, signal);
    const expected = doc.pages.flatMap((pg, i) =>
      expectedLines(
        pg,
        hits.filter((h) => h.page === i),
        true,
      ),
    );
    if (reread.sections.length !== 1 || reread.sections[0]!.text !== expected.join('\n'))
      throw Error('word-check');
    return bytes;
  }
  const sheets = doc.pages.map((p, i) =>
    plan(
      p,
      hits.filter((h) => h.page === i),
      (doc.areas ?? []).filter((a) => a.page === i),
    ),
  );
  const bytes = makePdf(sheets);
  await verifyPdf(
    bytes,
    sheets,
    doc.pages.map((p, i) =>
      expectedLines(
        p,
        hits.filter((h) => h.page === i),
      ),
    ),
  );
  return bytes;
}
export async function download(bytes: Uint8Array, name: string, mime: string) {
  if (desktop) {
    // Nur den Vorschlag vereinheitlichen. Der Name des Originals bleibt unverändert.
    const suggested = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    const status = await window.pseudodoc?.save(suggested, bytes).catch(() => 'failed');
    if (status !== 'saved') throw new SaveError(status);
    return;
  }
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const docxReason = (code: string): ImportProblem['reason'] =>
  code === 'docxRevision'
    ? 'revisions'
    : code === 'docxActive'
      ? 'active'
      : code === 'docxResources'
        ? 'resources'
        : 'format';
export async function importDocument(file: File): Promise<Doc> {
  try {
    return await readDocument(file);
  } catch (error) {
    if (error instanceof ImportProblem) throw error;
    if (
      desktop &&
      error instanceof Error &&
      /^docx(?:External|Field|Media|Geometry|Unsupported|Invalid|Encrypted)$/.test(error.message)
    )
      throw error;
    const code = error instanceof Error ? error.message : '';
    throw new ImportProblem(
      file.name,
      code.startsWith('docx')
        ? docxReason(code)
        : code === 'pdf-form' || code === 'pdf-annotation'
          ? 'forms'
          : code === 'pdf-active'
            ? 'active'
            : code === 'pages'
              ? 'pages'
              : code === 'resources'
                ? 'resources'
                : 'format',
    );
  }
}
async function readDocument(file: File): Promise<Doc> {
  if ((!/\.(pdf|docx)$/i.test(file.name) && !(desktop && /\.(dotx|xml)$/i.test(file.name))) || !file.size)
    throw new ImportProblem(file.name, 'format');
  if (file.size > 10_000_000) throw new ImportProblem(file.name, 'size');
  const bytes = new Uint8Array(await file.arrayBuffer()),
    hash = await digest(bytes);
  const format = /\.pdf$/i.test(file.name) ? 'PDF' : 'DOCX';
  const doc: Doc = {
    id: uuid(),
    name: file.name,
    format,
    language: '—',
    hash,
    imported: true,
    attached: true,
    protectedExport: false,
    choices: {},
    manual: {},
    areas: [],
    pages: [],
    modelResults: {},
    previews: [],
  };
  if (format === 'DOCX') {
    const w = await (desktop ? readWord(bytes) : readDocx(bytes, new AbortController().signal));
    // Nur den Befund des bereits größen- und CRC-geprüften Word-Pakets verwenden.
    doc.sourceMeta = w.removed.includes('metadata') ? ['wordMetadata'] : [];
    doc.pages = w.sections.map((section) => ({
      wordSectionId: section.id,
      scan: false,
      lines: section.blocks.map((b) => b.text),
    }));
    doc.protectedExport =
      desktop ||
      (w.sections.length === 1 &&
        w.sections[0]!.kind === 'body' &&
        w.sections[0]!.flow.every((f) => f.kind === 'paragraph') &&
        w.sections.every(
          (s) =>
            !sectionImages(s).length &&
            s.blocks.every((b) => !b.list && b.runs.every((r) => !r.reference && !r.field && !r.pageBreak)),
        ));
  } else {
    const task = openPdf(bytes);
    let locked = false;
    task.onPassword = () => {
      locked = true;
      void task.destroy();
    };
    try {
      const pdf = await task.promise.catch((e: unknown) => {
        throw locked ? new ImportProblem(file.name, 'password') : e;
      });
      if (pdf.numPages > 30) throw Error('pages');
      const meta = (await pdf.getMetadata().catch(() => null)) as {
        info?: Record<string, unknown>;
        metadata?: unknown;
      } | null;
      const info = meta?.info ?? {};
      doc.sourceMeta = [
        ['Author', 'author'],
        ['Title', 'title'],
        ['Subject', 'subject'],
        ['Keywords', 'keywords'],
        ['Creator', 'creator'],
        ['Producer', 'producer'],
      ]
        .filter(([k]) => typeof info[k!] === 'string' && String(info[k!]).trim())
        .map(([, v]) => v!)
        .concat(meta?.metadata ? ['xmp'] : []);
      if ((await pdf.getJSActions()) || (await pdf.getAttachments()) || (await pdf.getMarkInfo())?.Suspects)
        throw Error('pdf-active');
      if (await pdf.getFieldObjects()) throw Error('pdf-form');
      let compatible = true,
        total = 0;
      for (let n = 1; n <= pdf.numPages; n++) {
        const prior: boolean = compatible;
        if (desktop) compatible = true;
        const src = await pdf.getPage(n),
          v = src.getViewport({ scale: 1 });
        total += v.width * v.height;
        if (total > 12_000_000 || v.width < 1 || v.height < 1 || v.width * v.height > 4_000_000)
          throw Error('resources');
        // Randlose Linkflächen ohne eigene Darstellung werden beim Neuaufbau verworfen.
        const annotations = await src.getAnnotations();
        if (
          annotations.some(
            (a) =>
              !desktop ||
              a.annotationType !== AnnotationType.LINK ||
              a.hasAppearance ||
              a.borderStyle?.width !== 0 ||
              a.actions ||
              a.action ||
              a.attachment,
          )
        )
          throw Error('pdf-annotation');
        const content = await src.getTextContent(),
          items = content.items.filter((item): item is TextItem => 'str' in item && !!item.str);
        const art = await sourceGraphics(src);
        const advances = desktop ? await glyphWidths(src) : undefined;
        if (!art.supported) compatible = false;
        if (items.length > 4000 || items.reduce((len, it) => len + it.str.length, 0) > 60000)
          throw Error('resources');
        const page: Page = {
          scan: items.length === 0 || (art.hidden && (desktop || art.image)),
          lines: items.map((item) => item.str),
          geometry: {
            width: v.width,
            height: v.height,
            boxes: art.boxes,
            rows: items.map((item) => {
              const [a, b, c, d, x, y] = item.transform,
                style = content.styles[item.fontName];
              const resource = src.commonObjs.has(item.fontName) ? src.commonObjs.get(item.fontName) : null;
              const font: Font =
                style?.fontFamily === 'monospace'
                  ? resource?.bold
                    ? 'Courier-Bold'
                    : 'Courier'
                  : style?.fontFamily === 'serif'
                    ? 'Times-Roman'
                    : 'Helvetica';
              if (b !== 0 || c !== 0 || a! <= 0 || d! <= 0 || Math.abs(a! - d!) > 0.01 || item.dir !== 'ltr')
                compatible = false;
              if (desktop) {
                const [vx, vy] = v.convertToViewportPoint(x!, y!);
                const rawAngle = ((Math.atan2(-b!, a!) * 180) / Math.PI + v.rotation + 360) % 360;
                const axis = Math.round(rawAngle / 90) * 90;
                // Bei leicht gedrehten Zeilen den exakten Winkel behalten.
                // Die Bildausgabe verlangt dafür zusätzlich eine Zeichenzuordnung.
                const angle = Math.abs(rawAngle - axis) <= 1e-6 ? axis % 360 : rawAngle;
                const size = Math.hypot(c!, d!) * v.scale;
                const displayWidth = item.width * v.scale;
                const uncertain =
                  (angle % 90 !== 0 && Math.min(angle, 360 - angle) > 2) ||
                  !(a! * d! - b! * c! > 0) ||
                  !Number.isFinite(size) ||
                  size <= 0 ||
                  !displayWidth ||
                  item.dir !== 'ltr' ||
                  Math.abs(a! * c! + b! * d!) > 0.01;
                const family = fonts.find((f) => f === resource?.name) ?? font;
                const color = advances?.colors.get(item.str) ?? advances?.fontColors.get(item.fontName);
                return {
                  x: vx!,
                  y: vy!,
                  size,
                  font: family,
                  color: color && color !== '#000000' ? color : undefined,
                  angle,
                  displayWidth,
                  uncertain,
                  advances: advances?.advances(item.str, size, displayWidth),
                };
              }
              return { x: x!, y: v.height - y!, size: d!, font };
            }),
          },
        };
        if (v.rotation || page.scan) compatible = false;
        if (compatible) {
          const bounds = page.geometry!.rows.map((r, i) => ({
            x: r.x,
            y: r.y - r.size * 0.82,
            w: widthOf(page.lines[i]!, r.font, r.size),
            h: r.size,
          }));
          if (
            bounds.some(
              (r, i) =>
                r.x < 0 ||
                r.y < 0 ||
                r.x + r.w > v.width + 0.01 ||
                r.y + r.h > v.height + 0.01 ||
                bounds
                  .slice(0, i)
                  .some(
                    (o) =>
                      Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x) > 0.05 &&
                      Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y) > 0.05,
                  ),
            )
          )
            compatible = false;
          // Von Quellgrafiken überdeckte Schrift darf nicht als neuer sichtbarer Text ausgegeben werden.
          if (
            bounds.some((r) =>
              art.boxes.some(
                (b) =>
                  r.x < b.x + b.w &&
                  r.x + r.w > b.x &&
                  r.y < v.height - b.y &&
                  r.y + r.h > v.height - b.y - b.h,
              ),
            )
          )
            compatible = false;
        }
        doc.pages.push(page);
        const rendered = !desktop || compatible ? await pixels(src) : undefined;
        if (!desktop) doc.previews!.push(rendered!.toDataURL('image/png'));
        if (compatible) {
          // Nur wenn der komplette unveränderte Seitenaufbau aus sichtbarem Text pixelgleich ist.
          try {
            const probe = openPdf(makePdf([plan(page, [])]));
            try {
              const rebuilt = await probe.promise;
              if (!equalPixels(rendered!, await pixels(await rebuilt.getPage(1)))) compatible = false;
            } finally {
              await probe.destroy();
            }
          } catch {
            compatible = false;
          }
        }
        if (desktop) {
          if (!compatible && !page.scan) {
            page.decoration = await reconstruct(src, page);
            compatible = !!page.decoration;
          }
          page.vector = compatible;
          page.rotation = v.rotation;
          compatible = prior && compatible;
        }
        src.cleanup();
      }
      doc.protectedExport = compatible;
    } finally {
      await task.destroy();
    }
  }
  if (doc.pages.reduce((n, p) => n + p.lines.join('\n').length, 0) > 60_000) throw Error('resources');
  // ponytail: grobe Sprachschätzung über Funktionswörter, genügt für die Platzhaltersprache.
  const all = doc.pages
      .map((p) => p.lines.join(' '))
      .join(' ')
      .toLowerCase(),
    count = (re: RegExp) => all.match(re)?.length ?? 0;
  doc.language =
    count(/\b(il|della|che|per|di|una)\b/g) > count(/\b(der|die|und|das|mit|ist)\b/g) ? 'IT' : 'DE';
  return doc;
}

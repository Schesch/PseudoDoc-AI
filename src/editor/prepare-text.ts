import { categoryName, type Locale } from '../i18n/editor';
import { REDACTION_BLOCK } from '../core/output-mode';
import { normalizedText } from '../core/text-normalization';
import { inside, masks, overlaps } from '../graphics/review';
import type { PdfDocument } from '../pdf/engine';
import { acceptedHits, canExport, type State } from './state';

const placeholder = /\[[^\[\]\n]{1,60} \d+\]/gu;
type Range = { start: number; end: number; category?: string };
// Sitzungsgebunden, wird beim Schließen des Dokuments verworfen.
export const newTextKey = () => ({ slots: new Map<string, string>(), counts: new Map<string, number>() });
export type PreparedText = { text: string; mapping: Map<string, string> };

// Nur für die Textkopie. Bilder, Metadaten, Dateinamen und interne Trefferkennungen
// (die Originaltext enthalten können) gehören nie in die Zwischenablage.
export function prepareText(
  state: State,
  textAt: (page: number) => string,
  pdf: Pick<PdfDocument, 'spanBoxes'> | null,
  locale: Locale,
  keyring = newTextKey(),
): PreparedText | null {
  if (!canExport(state) || (state.kind === 'pdf') !== !!pdf) return null;
  if (state.boxes.some((b) => !state.pageSupport[b.page] || !pdf)) return null;
  const hits = acceptedHits(state);
  if (!hits.length || hits.some((h) => !state.pageSupport[h.page])) return null;
  const mapping = new Map<string, string>();
  const { slots, counts } = keyring;
  const pages: string[] = [];
  const sources = state.pageSupport.map((p) => textAt(p.page));
  const reserved = new Set(sources.flatMap((value) => value.match(placeholder) ?? []));
  for (const p of state.pageSupport) {
    if (p.hiddenText || p.unsafe) return null;
    const source = sources[p.page]!;
    const ranges: Range[] = [];
    for (const { span } of hits.filter((h) => h.page === p.page)) {
      const { start, end, text, type } = span;
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        start >= end ||
        end > source.length ||
        source.slice(start, end) !== text
      )
        return null;
      ranges.push({ start, end, category: categoryName(type, locale) });
    }
    if (pdf) {
      const areas = [
        ...state.boxes.filter((b) => b.page === p.page).map((b) => b.box),
        ...(p.graphics ?? []).flatMap((g) => masks(g, state.graphicChoices)),
      ];
      if (areas.some((box) => !inside(box, box))) return null;
      // Rechtecke gelten auch für die Textkopie. Angeschnittene Wörter
      // vollständig entfernen, bei unklarer Zuordnung keine Kopie anbieten.
      if (p.raster) {
        const words = p.visibleWords ?? [];
        const located = new Uint8Array(source.length);
        const selected = ranges.slice();
        for (const { start, end, box } of words) {
          if (
            !Number.isInteger(start) ||
            !Number.isInteger(end) ||
            start < 0 ||
            start >= end ||
            end > source.length ||
            !inside(box, box)
          )
            return null;
          located.fill(1, start, end);
          // OCR entfernt immer das gesamte Wort, auch bei einem Teiltreffer.
          const partial = selected.some(
            (r) => r.start < end && r.end > start && (r.start > start || r.end < end),
          );
          if (partial || areas.some((a) => overlaps(box, a))) ranges.push({ start, end });
        }
        for (let i = 0; i < source.length; i++) if (!located[i] && /\S/u.test(source[i]!)) return null;
      } else if (areas.length) {
        for (const m of source.matchAll(/\S+/gu)) {
          const start = m.index,
            end = start + m[0].length;
          const boxes = pdf.spanBoxes(p.page, start, end);
          if (!boxes.length || boxes.some((b) => !inside(b, b))) return null;
          if (boxes.some((b) => areas.some((a) => overlaps(a, b)))) ranges.push({ start, end });
        }
      }
    }
    const merged: Range[] = [];
    for (const r of ranges.sort((a, b) => a.start - b.start || b.end - a.end)) {
      const last = merged.at(-1);
      if (!last || r.start >= last.end) merged.push(r);
      else if (last.start !== r.start || last.end !== r.end || last.category !== r.category) {
        // Bei Überlappungen ist die Zuordnung mehrdeutig.
        last.end = Math.max(last.end, r.end);
        delete last.category;
      }
    }
    let pos = 0,
      out = '';
    for (const { start, end, category } of merged) {
      out += source.slice(pos, start);
      pos = end;
      if (!category) {
        out += REDACTION_BLOCK;
        continue;
      }
      const value = source.slice(start, end),
        key = category + '\0' + normalizedText(value);
      let label = slots.get(key);
      if (!label) {
        let n = counts.get(category) ?? 0;
        do {
          label = '[' + category + ' ' + ++n + ']';
        } while (reserved.has(label));
        counts.set(category, n);
        slots.set(key, label);
      }
      if (!mapping.has(label)) mapping.set(label, value);
      out += label;
    }
    pages.push(out + source.slice(pos));
  }
  return { text: pages.join('\n\n'), mapping };
}

// Nur selbst erzeugte Platzhalter umschalten. Bereits im Original vorhandene
// Bezeichnungen wurden beim Nummerieren reserviert.
export function textWithMasks(preview: PreparedText, black: ReadonlySet<string>, all: boolean) {
  return preview.text.replace(placeholder, (label) =>
    preview.mapping.has(label) && (all || black.has(label)) ? REDACTION_BLOCK : label,
  );
}

export function checkedTextBytes(text: string) {
  const bytes = new TextEncoder().encode(text);
  if (!text.trim() || new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) !== text)
    throw Error('text-output');
  return bytes;
}

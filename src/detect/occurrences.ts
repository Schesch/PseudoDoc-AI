import type { Span } from '../core/types';
import { foldedText, normalizedText } from '../core/text-normalization';

/** Eine PDF-Seite oder zusammenhängender Word-Text innerhalb genau eines Absatzes. */
export interface DetectionPart { text: string; spans: Span[]; ocr?: boolean }
type Seed = { span: Span; capitalized: boolean };
interface Node { next: Map<string,Node>; seed?: Seed }
const tokens = /[\p{L}\p{M}\p{N}_]+|[^\p{L}\p{M}\p{N}_]/gu;
const compoundJoin = /^[’'‐‑-]$/u;
const word = /[\p{L}\p{M}\p{N}_]/u;
const proper = String.raw`\p{Lu}[\p{L}\p{M}]*(?:[-’'‐‑]\p{Lu}[\p{L}\p{M}]*)*`;
const surnameEnd = new RegExp(String.raw`(?:^|[ \t])(${proper})$`, 'u');
const splitCompound = String.raw`(?:\p{Lu}[\p{L}\p{M}]*[ \t]\p{Ll}{1,12}[-‐‑]\p{Lu}[\p{L}\p{M}]+|\p{Lu}[\p{L}\p{M}]+[-‐‑]\p{Lu}[\p{L}\p{M}]*[ \t]\p{Ll}{1,2})`;
const splitSurnameEnd = new RegExp(String.raw`(?:^|[ \t])(${splitCompound})$`, 'u');
const common = new Set(('Herr Herrn Frau Familie Doktor Firma Bank Haus Platz Markt Mai Juni Juli Sommer Winter Morgen Abend Mitte Gruppe Team Projekt Arbeit Vertrag Rechnung Anlage Person Datum Seite General Family Company Project Office Street Park May March April June July Summer Spring Fall Green White Black Brown House Case Studio Via Piazza Marzo Maggio Giugno Luglio Agosto Data Dottore Famiglia Comune Parte Centro Progetto').toLowerCase().split(' '));
// Die Ortsangabe braucht eine fünfstellige PLZ und ein plausibles Ende der Anschrift.
const postal = /(?:^[ \t]*|[,·;\t][ \t]*|\b(?:PLZ|CAP|ZIP(?: Code)?)\s*:?\s*)(\d{5}[ \t]+(\p{Lu}[\p{L}\p{M}’'-]{2,}(?:[ \t]+\p{Lu}[\p{L}\p{M}’'-]+){0,2}))(?=[ \t]*(?:\([A-Z]{2}\)|[·,;.)]|$|\r?\n))/gmu;
const unit = /^(?:eur(?:os?)?|usd|chf|dollars?|francs?|franken|pfund|sterline|pounds?|stück|pezzi|units?|items?|prozent|percent|litri|liter|litres?|metri|meters?|meter|kilogramm|kg)\b/iu;

function register(root: Node, value: string, span: Span, capitalized = false) {
  const key = normalizedText(value);
  if (key.length < 2 || !/[\p{L}\p{N}]/u.test(key) || common.has(key)) return;
  let node = root;
  for (const token of key.match(tokens) ?? []) {
    let child = node.next.get(token);
    if (!child) { child = { next: new Map() }; node.next.set(token, child); }
    node = child;
  }
  // Ein vollständiger Originaltreffer ist aussagekräftiger als ein abgeleiteter Nachname.
  if (!node.seed || (node.seed.capitalized && !capitalized)) node.seed = { span, capitalized };
}

function surname(span: Span, ocr: boolean) {
  if (span.type !== 'PERSON') return;
  const name = span.text.normalize('NFC').trim();
  const match = (ocr ? splitSurnameEnd.exec(name) : null) ?? surnameEnd.exec(name);
  if (!match) return;
  const prefix = name.slice(0, match.index).trim().replace(/\b(?:Herrn?|Frau|Familie|Dott(?:\.ssa)?|Dr|Ing|RA|Avv|Sig(?:\.ra)?|Mrs?|Ms)(?=\.|\s|$)\.?\s*/giu, '').trim();
  const value = match[1]!.replace(/[ \t]/g, '');
  if (!/\p{Lu}[\p{Ll}\p{M}]+/u.test(prefix) || value.length < 4 || common.has(normalizedText(value))) return;
  return value;
}

/** Längere vollständige Vorkommen ersetzen nur vollständig darin enthaltene Teiltreffer.
 * Überschneidende Ränder behalten ihre bereits erkannte Abdeckung. Bei gleichen Grenzen
 * bleibt die ursprüngliche Kategorie erhalten. */
function cover(parts: Span[], additions: Span[]) {
  const ordered = [...parts, ...additions].sort((a,b) => a.start - b.start || b.end - a.end);
  const result: Span[] = [];
  let end = -1;
  for (const span of ordered) if (span.end > end) {
    result.push(span);
    end = span.end;
  }
  return result;
}

/** Genau ein Durchgang mit den ursprünglichen Treffern als Quelle, keine Kaskade.
 * Der Wortindex wird einmal im RAM für dieses Dokument aufgebaut. */
export function propagateOccurrences(parts: readonly DetectionPart[]): Span[][] {
  const root: Node = { next: new Map() }, compounds = new Map<string, Span>();
  const local = parts.map(part => {
    const extra: Span[] = [];
    for (const match of part.text.matchAll(postal)) {
      const place = match[2]!, value = match[1]!, end = match.index! + match[0].length;
      if (unit.test(place)) continue;
      const span: Span = { start: end-value.length, end, text: value, type: 'ADDRESS', source: 'validator', confidence: 0.88 };
      extra.push(span);
      if (place.length >= 4 && !common.has(normalizedText(place))) register(root, place, span, true);
    }
    for (const span of part.spans) if (span.type === 'ORGANIZATION') {
      const prefix = /\b(?:Cassa|Banca|Banco)[ \t]+$/u.exec(part.text.slice(Math.max(0,span.start-10),span.start));
      if (prefix) extra.push({ type: span.type, source: 'context', confidence: span.confidence, start: span.start-prefix[0].length, end: span.end, text: prefix[0]+span.text });
    }
    for (const span of [...part.spans, ...extra]) {
      register(root, span.text, span);
      const value = surname(span, part.ocr === true);
      if (!value) continue;
      register(root, value, span, true);
      if (/[-‐‑]/u.test(value)) compounds.set(normalizedText(value), span);
    }
    return cover(part.spans, extra);
  });
  return parts.map(({ text, ocr }, index) => {
    const folded = foldedText(text), pieces = [...folded.text.matchAll(tokens)], found: Span[] = [];
    for (let i=0; i<pieces.length; i++) {
      const first = pieces[i]!, prev = pieces[i-1]?.[0];
      if (prev && (word.test(prev) || (compoundJoin.test(prev) && word.test(pieces[i-2]?.[0] ?? '')))) continue;
      let node = root.next.get(first[0]), longest: Span | undefined;
      for (let j=i; node; j++) {
        const last = pieces[j]!, next = pieces[j+1]?.[0];
        if (node.seed && !(next && (word.test(next) || (compoundJoin.test(next) && word.test(pieces[j+2]?.[0] ?? ''))))) {
          const start = folded.starts[first.index!]!, end = folded.ends[last.index!+last[0].length-1]!, value = text.slice(start,end);
          if (!node.seed.capitalized || /^\p{Lu}/u.test(value)) longest = { type: node.seed.span.type, source: 'context', confidence: node.seed.span.confidence, start, end, text: value };
        }
        node = next === undefined ? undefined : node.next.get(next);
      }
      if (longest) found.push(longest);
    }
    // Nur bei einer OCR-Seite: ein innerer Abstand im bereits belegten Doppelnamen.
    if (ocr && compounds.size) {
      const pattern = new RegExp(String.raw`(?<![\p{L}\p{M}\d’'‐‑-])${splitCompound}(?![\p{L}\p{M}\d’'‐‑-])`, 'gu');
      for (const match of text.matchAll(pattern)) {
        if (!/[ \t]/.test(match[0])) continue;
        const span = compounds.get(normalizedText(match[0].replace(/[ \t]/g, '')));
        if (span) found.push({ type: span.type, source: 'context', confidence: span.confidence, start: match.index!, end: match.index!+match[0].length, text: match[0] });
      }
    }
    return cover(local[index]!,found);
  });
}

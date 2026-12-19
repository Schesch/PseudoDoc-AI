import type {Span} from '../core/types';
import {propagateOccurrences,type DetectionPart} from '../detect/occurrences';
import {textSegments,type WordBlock,type WordDocument} from '../docx/types';
import {validateMarks} from '../docx/write';
import {inside} from '../graphics/review';
import type {PdfDocument} from '../pdf/engine';
import type {PageSupport} from '../pdf/page-support';
import type {Hit} from './state';

export interface LocatedPart extends DetectionPart { page: number; offset: number }

export function wordParts(page: number, block: WordBlock, spans: Span[]): LocatedPart[] {
  return textSegments(block,0,block.text.length).map(segment => {
    const local: Span[] = [];
    for (const span of spans) {
      const start = Math.max(segment.start,span.start), end = Math.min(segment.end,span.end);
      if (start >= end) continue;
      const text = block.text.slice(start,end);
      if (text.trim()) local.push({ ...span, start: start-segment.start, end: end-segment.start, text });
    }
    return { page, offset: block.offset+segment.start, text: segment.text, spans: local };
  });
}

function documentHits(parts: LocatedPart[], spansByPart: Span[][]): Hit[] {
  return spansByPart.flatMap((spans,i) => {
    const { page, offset } = parts[i]!;
    return spans.map(local => {
      const span = { ...local, start: local.start+offset, end: local.end+offset };
      return { id: `${page}:${span.start}:${span.end}:${span.type}`, page, span,
        label: `${span.type}:${span.text}`, accepted: true, reviewed: false };
    });
  });
}

export function checkedWordHits(document: WordDocument, parts: LocatedPart[]) {
  const hits = documentHits(parts,propagateOccurrences(parts));
  validateMarks(document,hits.map(h => ({section:h.page,...h.span})));
  return hits;
}

export function checkPdfPositions(doc: PdfDocument, support: readonly PageSupport[], hits: Hit[]) {
  const unlocated = new Set<number>(), valid: Hit[] = [];
  const byPage = new Map<number,Hit[]>();
  for (const h of hits) {
    const entries = byPage.get(h.page);
    if (entries) entries.push(h);
    else byPage.set(h.page,[h]);
  }
  for (const [page,entries] of byPage) {
    const text = doc.pageText(page), size = doc.pageSize(page), status = support[page];
    const located = status?.analysable && status.raster ? new Uint8Array(text.length) : null;
    if (located) for (const w of status?.visibleWords ?? []) located.fill(1,w.start,w.end);
    for (const hit of entries) {
      const {span} = hit;
      try {
        if (!status || text.slice(span.start,span.end)!==span.text) throw Error('geometry');
        if (located) for (let i=span.start;i<span.end;i++) if (!located[i] && /\S/u.test(text[i]!)) throw Error('geometry');
        const boxes = doc.spanBoxes(page,span.start,span.end);
        if (!boxes.length || boxes.some(b => !inside(b,{x0:0,y0:0,x1:size.width,y1:size.height}))) throw Error('geometry');
        valid.push(hit);
      } catch {
        unlocated.add(page);
      }
    }
  }
  return {hits: valid, unlocated};
}

export function checkedPdfHits(doc: PdfDocument, support: readonly PageSupport[], parts: LocatedPart[]) {
  const ready = parts.filter(part => support[part.page]?.analysable);
  const blocked = parts.filter(part => !support[part.page]?.analysable);
  const hits = [...documentHits(ready,propagateOccurrences(ready)),...documentHits(blocked,blocked.map(part => part.spans))];
  return checkPdfPositions(doc,support,hits);
}

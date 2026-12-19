import { findTerm, hitsFor } from './recognition';
import { never } from './output';
import type { Doc, Hit, Mode, Project, Term } from './types';

export type Match = {
  docId: string;
  page: number;
  start: number;
  end: number;
  text: string;
  key: string;
  status: 'open' | 'masked' | 'locked' | 'overlap';
};

export type SearchPage = { doc: Doc; page: number; text: string; hits: Hit[] };

/** Vor dem Tippen einmal aufbauen. Nicht zugeordnete Originale und reine Bildseiten explizit ausweisen. */
export function searchable(project: Project, office: Term[], doc: Doc, hits: Hit[], folder: boolean) {
  const pages: SearchPage[] = [], skipped: string[] = [];
  for (const d of folder ? project.docs : [doc]) {
    if (!d.attached || !d.pages.length) {
      skipped.push(d.name);
      continue;
    }
    const found = d === doc ? hits : hitsFor(d, project, office);
    if (d.pages.some((pg) => pg.scan && !pg.lines.join('').trim())) skipped.push(d.name);
    d.pages.forEach((pg, page) => {
      const text = pg.lines.join('\n');
      if (text.trim()) pages.push({ doc: d, text, page, hits: found.filter((h) => h.page === page) });
    });
  }
  return { pages, skipped };
}

export function searchText(pages: SearchPage[], query: string, matchCase: boolean) {
  const matches: Match[] = [];
  for (const { doc, text, page, hits } of pages) {
    for (const span of findTerm(text, query)) {
      if (matchCase && span.text.replace(/\s+/gu, ' ') !== query.trim().replace(/\s+/gu, ' ')) continue;
      const touches = hits.filter((h) => h.start < span.end && h.end > span.start);
      const exact = touches.find((h) => h.start === span.start && h.end === span.end);
      const status = touches.some((h) => h.mode !== 'keep' && h.start <= span.start && h.end >= span.end)
        ? 'masked'
        : touches.some((h) => h.explicit || never(h))
          ? 'locked'
          : touches.some((h) => h !== exact) || span.text.length > 600
            ? 'overlap'
            : 'open';
      matches.push({ ...span, page, status, docId: doc.id, key: exact?.key ?? [page, span.start, span.end, 'other'].join('/') });
    }
  }
  return matches;
}

/** Nur die angezeigten, gewählten Textstellen ändern. Bei exakten Treffern bleibt die bisherige Partei erhalten. */
export function markMatches(p: Project, items: Match[], mode: Exclude<Mode, 'keep'>): Project {
  return {
    ...p,
    docs: p.docs.map((d) => {
      const here = items.filter((m) => m.status === 'open' && m.docId === d.id);
      if (!here.length) return d;
      const manual = { ...d.manual }, choices = { ...d.choices };
      for (const { start, end, text, key } of here) {
        if (key.endsWith('/other') && !manual[key])
          manual[key] = { start, end, text, category: 'other', sources: ['manual'] };
        choices[key] = mode;
      }
      return { ...d, manual, choices };
    }),
  };
}

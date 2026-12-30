import {
  categories,
  categoryName,
  defaultModes,
  normalize,
  uuid,
  type Area,
  type Category,
  type Doc,
  type Hit,
  type LabelStyle,
  type Locale,
  type Mode,
  type Term,
  type Translate,
} from '../../pro/src/types';
import { emptyProject, findTerm, desktopFindings, pieces } from '../../pro/src/recognition';
import { importDocument } from '../../pro/src/files';
import { analyze } from '../../pro/src/live';

export type Profile = 'redact' | 'alias' | 'custom';
export type Modes = Record<Category, Mode>;
export interface Rules {
  profile: Profile;
  custom: Modes;
  style: LabelStyle;
}
export type Options = {
  locale: Locale;
  main: Rules;
  fast: Rules;
  linked: boolean;
  global: boolean;
  source: string;
  auto: 'no' | 'text' | 'files';
  reveal: boolean;
  preview: boolean;
  imageFallback: boolean;
  background: boolean;
  services: boolean;
  history: boolean;
};
const rules = (): Rules => ({ profile: 'redact', custom: { ...defaultModes }, style: 'role' });
export const defaults = (): Options => ({
  locale: 'de',
  main: rules(),
  fast: rules(),
  linked: true,
  global: true,
  source: '',
  auto: 'no',
  reveal: false,
  preview: false,
  imageFallback: true,
  background: false,
  services: true,
  history: false,
});
export const translator =
  (lang: Locale): Translate =>
  (de, it, en) =>
    ({ de, it, en })[lang];
export const applied = (r: Rules, c: Category): Mode => (r.profile === 'custom' ? r.custom[c] : r.profile);
export type Origin = 'project' | 'global' | 'manual' | 'gliner' | 'rule' | 'area';
export type Mark = Hit & { origin: Origin; fragment?: boolean };
export type Mask = Area & { image?: string; crop?: { x: number; y: number; w: number; h: number } };
export interface Entry extends Doc {
  raw: Uint8Array;
  marks: Mark[];
  areas: Mask[];
  revision: number;
  exported?: number;
  changed: number;
  failure?: string;
  modelVersion: string;
  scheme: Rules;
  images?: boolean;
}
export interface Folder {
  id: string;
  name: string;
  single: boolean;
  terms: Term[];
  docs: Entry[];
  changed: number;
  serial: Partial<Record<Category, number>>;
  language: Locale;
}
export interface Data {
  version: 2;
  projects: Folder[];
  office: Term[];
  preferences: Options;
}
export const folder = (name: string, language: Locale, single = false): Folder => ({
  id: uuid(),
  name,
  language,
  single,
  terms: [],
  docs: [],
  changed: Date.now(),
  serial: {},
});
export const description = (s: Mode, t: Translate) =>
  ({
    alias: t('Pseudonymisieren', 'Pseudonimizza', 'Pseudonymise'),
    redact: t('Schwärzen', 'Oscura', 'Redact'),
    keep: t('Unverändert', 'Invariato', 'Unchanged'),
  })[s];
export const modes: Mode[] = ['alias', 'redact', 'keep'];
export const profileName = (p: Profile, t: Translate) =>
  p === 'custom' ? t('Benutzerdefiniert', 'Personalizzato', 'Custom') : description(p, t);
export const key = (a: Span) => [a.page, a.start, a.end].join('/');
export interface Span {
  page: number;
  start: number;
  end: number;
}
export const pageText = (d: Doc, i: number) => d.pages[i]!.lines.join('\n');
export const spanText = (d: Doc, a: Span) => pageText(d, a.page).slice(a.start, a.end);
export const same = (a: Span, b: Span) => a.page === b.page && a.start < b.end && a.end > b.start;
export const source = (o: Origin, t: Translate) =>
  ({
    gliner: 'GLiNER',
    manual: t('Manuell', 'Manuale', 'Manual'),
    project: t('Projektbibliothek', 'Biblioteca progetto', 'Project library'),
    global: t('Global', 'Globale', 'Global'),
    rule: t('Regel', 'Regola', 'Rule'),
    area: t('Bereich', 'Area', 'Area'),
  })[o];
const identity = (s: string, c: Category) =>
  c +
  '/' +
  normalize(c === 'person' ? s.replace(/^(?:(?:frau|herrn?|signora?|sig\.ra|mr|mrs|ms|dott|dr)\.?\s+)+/iu, '') : s);
const letters = (n: number): string =>
  n > 26
    ? letters(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + ((n - 1) % 26))
    : String.fromCharCode(64 + n);
export function createMark(
  p: Folder,
  d: Entry,
  span: Span,
  category: Category,
  mode: Mode,
  origin: Origin,
  known: Map<string, Mark>,
) {
  const text = spanText(d, span),
    id = identity(text, category);
  let entity = known.get(id)?.entity;
  if (!entity) {
    const n = (p.serial[category] = (p.serial[category] ?? 0) + 1);
    const t = translator(p.language);
    const prefix =
      category === 'place'
        ? t('Ort', 'Luogo', 'Place')
        : category === 'org'
          ? t('Firma', 'Società', 'Company')
          : category === 'id'
            ? t('Nr.', 'N.', 'No.')
            : category === 'bank'
              ? t('Konto', 'Conto', 'Account')
              : category === 'tax'
                ? 'ID'
                : categoryName(category, t);
    const alias =
      prefix +
      ' ' +
      (d.scheme.style === 'role' && (category === 'person' || category === 'org')
        ? letters(n)
        : String(n).padStart(2, '0'));
    entity = { id: uuid(), category, names: [text], alias, mode };
  }
  const mark: Mark = {
    page: span.page,
    start: span.start,
    end: span.end,
    key: key(span),
    text,
    category,
    mode,
    origin,
    entity: { ...entity, names: [text] },
    explicit: origin === 'manual',
    sources: [origin === 'global' || origin === 'project' ? 'library' : origin],
  };
  known.set(id, mark);
  return mark;
}
export function catalog(p: Folder) {
  const known = new Map<string, Mark>();
  for (const d of p.docs) for (const m of d.marks) if (!m.fragment) known.set(identity(m.text, m.category), m);
  return known;
}
// Eine disjunkte Liste für Darstellung, Statistik und alle Ausgaben. Überdeckte Textreste
// werden nie als eigener Alias ausgegeben. Ein Ausschnitt verdrängt nur seinen eigenen Bereich.
function overlay(d: Doc, old: Mark[], next: Mark) {
  const result: Mark[] = [];
  for (const a of old) {
    if (!same(a, next)) {
      result.push(a);
      continue;
    }
    for (const [start, end] of [
      [a.start, next.start],
      [next.end, a.end],
    ] as const)
      if (end > start) {
        const text = pageText(d, a.page).slice(start, end);
        if (!text.trim()) continue;
        result.push({
          ...a,
          start,
          end,
          key: key({ page: a.page, start, end }),
          text,
          fragment: true,
          mode: a.mode === 'alias' ? 'redact' : a.mode,
        });
      }
  }
  result.push(next);
  return result;
}
const ordered = (a: Span, b: Span) => a.page - b.page || a.start - b.start || a.end - b.end;
export function manual(p: Folder, d: Entry, spans: Span[], category: Category, mode: Mode) {
  const known = catalog(p);
  let marks = d.marks;
  for (const span of spans) {
    if (!spanText(d, span).trim()) continue;
    marks = overlay(d, marks, createMark(p, d, span, category, mode, 'manual', known));
  }
  return { ...d, marks: marks.sort(ordered) };
}
export function effective(d: Entry) {
  let marks = d.marks;
  for (const area of d.areas)
    for (const token of area.keys) {
      const [page, start, end] = token.split('/').map(Number) as [number, number, number];
      const span = { page, start, end };
      const text = spanText(d, span);
      // Ältere Projekte können bei gezeichneten Flächen reine Leerraumtreffer
      // enthalten. Das Rechteck bleibt unabhängig vom Text wirksam.
      if (d.format === 'PDF' && /^\s+$/.test(text)) continue;
      const coverage: Mark = {
        ...span,
        key: token,
        text,
        category: 'other',
        origin: 'area',
        sources: ['area'],
        explicit: false,
        mode: 'redact',
        entity: { id: area.id, names: [], category: 'other', mode: 'redact', alias: '' },
      };
      marks = overlay(d, marks, coverage);
    }
  return [...marks].sort(ordered);
}
export function outputMarks(d: Entry) {
  if (!d.modelResults?.gliner || d.modelResults.gliner.length !== d.pages.length || d.modelVersion !== 'v4.2 B')
    throw Error('source');
  if (!d.attached || d.failure || d.pages.some((p) => p.scan)) throw Error('scan');
  if (
    d.format === 'PDF' &&
    d.areas.some((a) => {
      const geometry = d.pages[a.page]?.geometry;
      return !geometry || geometry.rows.some((row) => row.uncertain);
    })
  )
    throw Error('geometry');
  const marks = effective(d);
  for (const m of marks)
    if (m.start < 0 || m.start >= m.end || m.end > pageText(d, m.page).length || spanText(d, m) !== m.text)
      throw Error('geometry');
  return marks;
}
export function textFor(d: Entry, t: Translate) {
  const marks = outputMarks(d);
  return d.pages
    .map((_, i) =>
      pieces(
        pageText(d, i),
        marks.filter((m) => m.page === i),
      )
        .map((part) => {
          if (part.mode === 'plain') return part.text.replaceAll('\uFFFC', '');
          return (
            (part.mode === 'redact' ? t('[geschwärzt]', '[oscurato]', '[redacted]') : part.label) +
            '\n'.repeat((part.text.match(/\n/g) || []).length)
          );
        })
        .join(''),
    )
    .join('\n\n');
}

export function assign(p: Folder, targets: Entry[], office: Term[], scheme: Rules) {
  const known = catalog(p);
  const pool = Array.from(
    new Map([...p.docs, ...targets].filter((d) => d.attached && !d.failure).map((d) => [d.id, d])).values(),
  );
  const base = { ...emptyProject('', '', 'south'), docs: pool, packs: [] };
  const terms = new Map<string, { term: Term; origin: Origin }>();
  for (const list of [office, p.terms])
    for (const term of list) {
      const id = normalize(term.name),
        existing = terms.get(id);
      terms.set(id, {
        term: { ...term, mode: term.mode ?? existing?.term.mode },
        origin: list === office ? 'global' : 'project',
      });
    }
  const sorted = [...terms.values()].sort(
    (a, b) =>
      Number(a.origin === 'project') - Number(b.origin === 'project') ||
      a.term.name.length - b.term.name.length ||
      a.term.name.localeCompare(b.term.name),
  );
  for (const d of targets) {
    if (d.failure) continue;
    d.scheme = structuredClone(scheme);
    const old = d.marks.filter((m) => m.explicit);
    let marks: Mark[] = [];
    for (const h of desktopFindings(d, base)) {
      const m = createMark(
        p,
        d,
        h,
        h.category,
        applied(scheme, h.category),
        h.sources.includes('gliner') ? 'gliner' : 'rule',
        known,
      );
      if (marks.some((x) => same(x, m) && x.mode !== 'keep' && m.mode === 'keep')) continue;
      marks = overlay(d, marks, m);
    }
    for (const { term, origin } of sorted)
      for (const [page] of d.pages.entries()) {
        for (const span of findTerm(pageText(d, page), term.name)) {
          marks = overlay(
            d,
            marks,
            createMark(
              p,
              d,
              { ...span, page },
              term.category,
              term.mode ?? applied(scheme, term.category),
              origin,
              known,
            ),
          );
        }
      }
    for (const m of old) marks = overlay(d, marks, m);
    d.marks = marks.sort(ordered);
  }
  return targets;
}
export type Input = { name: string; bytes?: Uint8Array; error?: string };
export async function inspect(input: Input, scheme: Rules, run = true): Promise<Entry> {
  if (/\.(doc|dot|docm|dotm|rtf|odt|wps|flatopc)$/i.test(input.name)) throw Error('wordCopy');
  if (input.error || !input.bytes) throw Error(input.error || 'format');
  const raw = new Uint8Array(input.bytes);
  const doc = await importDocument(new File([raw], input.name));
  if (!doc.pages.length || doc.pages.some((p) => p.scan) || !doc.pages.some((p) => p.lines.join('').trim()))
    throw Error('scan');
  if (run) {
    try {
      doc.modelResults = await analyze(doc, ['gliner']);
    } catch {
      throw Error('model');
    }
  }
  const d: Entry = {
    ...doc,
    raw,
    marks: [],
    areas: [],
    scheme,
    changed: Date.now(),
    revision: 0,
    modelVersion: 'v4.2 B',
    images: doc.pages.some((p) => p.lines.some((s) => s.includes('\uFFFC'))),
  };
  delete d.previews;
  return d;
}
export const reason = (e: unknown) =>
  e && typeof e === 'object' && 'reason' in e ? String(e.reason) : e instanceof Error ? e.message : 'format';
export type Failure = { name: string; error: string };
export async function processBatch(
  input: Input[],
  p: Folder,
  office: Term[],
  scheme: Rules,
  progress: (phase: string, i: number) => Promise<void>,
) {
  if (!input.length || input.length > 20) throw Error('count');
  if (input.reduce((n, x) => n + (x.bytes?.length ?? 0), 0) > 40000000) throw Error('total');
  const docs: Entry[] = [],
    errors: Failure[] = [],
    indices: number[] = [];
  for (const [index, item] of input.entries()) {
    await progress('analyze', index);
    try {
      docs.push(await inspect(item, scheme));
      indices.push(index);
    } catch (error) {
      errors.push({ name: item.name, error: reason(error) });
    }
  }
  await progress('assign', docs.length);
  assign(p, docs, office, scheme);
  return { docs, errors, indices };
}
export function countBy(marks: Mark[], m: Mode) {
  return marks.filter((h) => h.mode === m).length;
}
export const isCategory = (v: unknown): v is Category => categories.includes(v as Category);

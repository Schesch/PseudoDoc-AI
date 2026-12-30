import { desktop } from './desktop';
import { detectDeterministic } from '../../../src/core/detect';
import { organizationRules } from './org-rules';
import { resolveRosterConflicts, rosterFindings } from '../../windows/roster';
import sampleData from './samples.json';
import preparedData from './prepared.json';
import {
  defaultModes,
  langOf,
  normalize,
  roleName,
  uuid,
  type Category,
  type Doc,
  type Entity,
  type Finding,
  type Hit,
  type Lang,
  type Mode,
  type Placeholder,
  type Model,
  type Pack,
  type Project,
  type Settings,
  type Source,
  type Term,
  type Workspace,
} from './types';

// Die Desktop-Quellen enthalten auch bei leeren Beispieldaten dieselben Schnittstellen.
type Sample = Pick<Doc, 'id' | 'name' | 'language' | 'pages'> & { project: string; format: string };
type PreparedPage = {
  sha256: string;
  spans: (Pick<Finding, 'start' | 'end' | 'text'> & { type: string })[];
};
const samples: Sample[] = sampleData;
const prepared: Record<string, Record<Model, PreparedPage[]>> = preparedData;

const typeMap: Record<string, Category> = {
  PERSON: 'person',
  ORGANIZATION: 'org',
  ADDRESS: 'place',
  EMAIL: 'contact',
  PHONE: 'contact',
  URL: 'contact',
  IP: 'contact',
  'CASE-ID': 'id',
  'DOCUMENT-ID': 'id',
  'VEHICLE-ID': 'id',
  'PROPERTY-ID': 'id',
  'TAX-ID': 'tax',
  'VAT-ID': 'tax',
  'BANK-ACCOUNT': 'bank',
  DATE: 'date',
  AMOUNT: 'amount',
};
export const category = (type: string): Category => typeMap[type] ?? 'other';
/** Regionale Namenskenntnis: fiktive Einträge, in der Oberfläche nicht aufgelistet. */
const seedTerms: Record<Pack, [string, Category][]> = process.env.PSEUDODOC_DESKTOP === '1' ? { south: [], north: [], italy: [] } : {
  south: [
    ['Lärchenbogen Technik GmbH', 'org'],
    ['Lärchenbogen Tecnica S.r.l.', 'org'],
    ['Alva Fichtenau', 'person'],
    ['Bozen', 'place'],
    ['Bolzano', 'place'],
  ],
  north: [
    ['Nebelgrat Werkstatt KG', 'org'],
    ['Elia Steinbogen', 'person'],
    ['Innsbruck', 'place'],
  ],
  italy: [
    ['Velafoglia Servizi S.r.l.', 'org'],
    ['Lina Valdombra', 'person'],
    ['Trento', 'place'],
  ],
};
const packTerms = (pack: Pack) =>
  seedTerms[pack].map(([name, category], i) => ({ id: pack + i, name, category }));
export const regional: Record<Pack, Term[]> = {
  south: packTerms('south'),
  italy: packTerms('italy'),
  north: packTerms('north'),
};
export const initialSettings = (): Settings => ({
  thorough: true,
  packs: desktop ? [] : ['south', 'italy', 'north'],
  defaults: { ...defaultModes },
  labelStyle: 'role',
});
export function emptyProject(name: string, ref: string, region: Pack, s = initialSettings()): Project {
  return {
    id: uuid(),
    name,
    ref,
    region,
    color: region === 'south' ? 'lime' : region === 'north' ? 'violet' : 'apricot',
    pinned: false,
    docs: [],
    entities: [],
    terms: [],
    models: desktop ? ['gliner'] : s.thorough ? ['gliner', 'bards'] : ['gliner'],
    packs: [...s.packs],
    defaults: { ...s.defaults },
    labelStyle: s.labelStyle,
    dismissed: [],
    register: [],
    lastOpened: Date.now(),
  };
}
export function sampleDoc(id: string): Doc {
  const s = samples.find((doc) => doc.id === id);
  if (!s) throw Error('sample');
  const result: Doc = {
    id: uuid(),
    sample: id,
    name: s.name,
    format: s.format as Doc['format'],
    language: s.language,
    pages: s.pages,
    choices: {},
    manual: {},
    areas: [],
    protectedExport: true,
    attached: true,
    modelResults: {},
  };
  const record = prepared[id];
  if (!record) {
    // Synthetisches Zusatzbeispiel ohne Modellanalyse: nur Regeln, Bibliotheken und Mappenwissen.
    result.hash = 'sample:' + id;
    return result;
  }
  result.hash = record.gliner.map((p) => p.sha256).join('.');
  for (const m of (desktop ? ['gliner'] : ['gliner', 'bards']) as Model[]) {
    result.modelResults![m] = record[m].map((p, page) =>
      p.spans.map((span) => {
        const text = s.pages[page]!.lines.join('\n');
        if (text.slice(span.start, span.end) !== span.text) throw Error('sample-span');
        return { ...span, category: category(span.type), sources: [m] };
      }),
    );
  }
  return result;
}
const prefixes: Record<Category, [string, string, string]> = {
  person: ['Person', 'Persona', 'Person'],
  org: ['Firma', 'Società', 'Company'],
  place: ['Ort', 'Luogo', 'Place'],
  contact: ['Kontakt', 'Contatto', 'Contact'],
  id: ['Nummer', 'Numero', 'Number'],
  tax: ['Steuer-Nr', 'Codice', 'Tax no'],
  bank: ['Konto', 'Conto', 'Account'],
  date: ['Datum', 'Data', 'Date'],
  amount: ['Betrag', 'Importo', 'Amount'],
  other: ['Begriff', 'Termine', 'Term'],
};
const word = (language: string, v: [string, string, string]) =>
  language.toUpperCase() === 'IT' ? v[1] : language.toUpperCase() === 'EN' ? v[2] : v[0];
export function addEntity(
  entities: Entity[],
  name: string,
  cat: Category,
  defaults: Record<Category, Mode> = defaultModes,
  preset?: Mode,
): Entity {
  const used = new Set(entities.map((e) => normalize(e.alias)));
  let i = 1;
  while (used.has(normalize(prefixes[cat][0] + ' ' + String(i).padStart(2, '0')))) i++;
  const e: Entity = {
    id: uuid(),
    category: cat,
    names: [name],
    alias: prefixes[cat][0] + ' ' + String(i).padStart(2, '0'),
    mode: preset ?? defaults[cat],
  };
  entities.push(e);
  return e;
}
const letter = (i: number) =>
  (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const named = (e: Entity) => e.category === 'person' || e.category === 'org';
/** Herkunft eines Platzhalters: eigener Platzhalter, nummeriert oder nach Rolle. */
function sigOf(e: Entity, p: Project) {
  if (e.customAlias) return 'custom:' + e.alias;
  if (p.labelStyle === 'number' || !named(e)) return 'num:' + e.category;
  return 'role:' + (e.role ?? e.category);
}
/** Nächster freier Platzhalter einer Partei (B2, Paket 1). Belegte Platzhalter anderer Parteien bleiben gesperrt. */
function allocate(
  register: Placeholder[],
  e: Entity,
  p: Project,
  lang: Lang,
  taken: Set<string>,
  write = true,
  sig = sigOf(e, p),
): Placeholder {
  const current = new Set(e.names.map(normalize)),
    own = normalize(e.names[0] ?? '');
  // H1: Weiterverwenden nur, solange die Partei alle Schreibweisen trägt, für die der Platzhalter je stand.
  // Die gespeicherten Schreibweisen wachsen mit (Vereinigung über die ganze Nutzungszeit), schrumpfen nie.
  const fits = register
    .map((x, i) => [x, i] as const)
    .filter(([x]) => x.entity === e.id && x.lang === lang && x.sig === sig && (x.names ?? []).every((n) => current.has(normalize(n))));
  // G-b: Nach dem Zusammenführen behält die Partei ihren eigenen Platzhalter (der ihren Hauptnamen trägt).
  const hit = fits.find(([x]) => (x.names ?? []).some((n) => normalize(n) === own)) ?? fits.at(-1);
  if (hit) {
    const [x, i] = hit,
      grown = [...new Map([...(x.names ?? []), ...e.names].map((n) => [normalize(n), n])).values()];
    if (write && grown.length !== (x.names ?? []).length) register[i] = { ...x, names: grown };
    return register[i]!;
  }
  // M-6/M-5: Ein Platzhaltertext gilt nur für eine Zusammensetzung einer Partei und ist in allen offenen Mappen
  // eindeutig. Dieselbe Partei darf ihn in einer anderen Sprache mitführen, solange sie alle Schreibweisen trägt.
  const free = (label: string) => {
    const k = normalize(label);
    return (
      !taken.has(k) &&
      register.every(
        (x) =>
          normalize(x.label) !== k ||
          (x.entity === e.id &&
            x.sig === sig &&
            (x.names ?? []).every((n) => current.has(normalize(n))) &&
            // Sechste Prüfung G-2: nur eigene Einträge, nicht beim Zusammenführen übernommene.
            (x.names ?? []).some((n) => normalize(n) === own)),
      )
    );
  };
  let label = '';
  for (let i = 0; !label; i++) {
    const candidate = sig.startsWith('custom:')
      ? e.alias + (i ? ' ' + (i + 1) : '')
      : sig.startsWith('num:') || sig.startsWith('neutral:')
        ? word(lang, prefixes[e.category]) + ' ' + String(i + 1).padStart(2, '0')
        : (e.role
            ? roleName(e.role, lang)
            : word(lang, e.category === 'org' ? ['Gesellschaft', 'Società', 'Company'] : prefixes.person)) +
          ' ' +
          letter(i);
    if (free(candidate)) label = candidate;
  }
  const entry = { label, entity: e.id, lang, sig, names: [...e.names] };
  if (write) register.push(entry);
  return entry;
}
/** Herkunft neutraler Datei-Platzhalter; im Stil „Nummeriert“ ist es der Platzhalter der Partei selbst. */
const neutralSig = (e: Entity, p: Project) => (p.labelStyle === 'number' ? 'num:' : 'neutral:') + e.category;
/**
 * Neutraler Platzhalter für Dateien an Dritte (Paket 3). Fünfte Prüfung: Er wird wie jeder andere beim ersten Bedarf
 * registriert (sobald ein Dokument „Neutrale Platzhalter“ wählt), bleibt so stabil und ist in allen offenen Mappen
 * eindeutig. Im Stil „Nummeriert“ ist es der registrierte Platzhalter der Partei selbst.
 */
export function neutralLabel(e: Entity, p: Project, language: string) {
  // G-3: die Partei der Mappe, nicht die Anzeige-Kopie mit überschriebenem Platzhalter.
  const real = p.entities.find((x) => x.id === e.id) ?? e;
  return allocate(p.register, real, p, langOf(language), new Set(), false, neutralSig(real, p)).label;
}
/** Aktueller Platzhalter einer Partei für die Sprache eines Dokuments. Nicht vergebene werden nur vorgeschaut. */
export function placeholder(e: Entity, p: Project, language: string) {
  // ponytail: Vorschau ohne andere Mappen und ohne Schreiben; vergeben wird nur in indexProject, mit allen offenen Mappen.
  return allocate(p.register, e, p, langOf(language), new Set(), false).label;
}
export function initialWorkspace(): Workspace {
  const settings = initialSettings();
  if (process.env.PSEUDODOC_DESKTOP === '1') return { projects: [], office: [], settings };
  const projects = [
    emptyProject('Akte Lärchenhof', 'LH-014', 'south', settings),
    emptyProject('Projekt Nordgrat', 'NG-008', 'north', settings),
    emptyProject('Studio Selvariva', 'SR-021', 'italy', settings),
    emptyProject('Gesprächsnotiz.docx', '', 'north', settings),
  ];
  for (const [i, p] of projects.entries()) {
    p.id = ['laerche', 'nordgrat', 'selvariva', 'single-notiz'][i]!;
    p.pinned = i < 2;
    p.lastOpened = 4 - i;
  }
  const single = projects[3]!;
  single.single = true;
  for (const p of projects.slice(0, 3))
    p.docs = samples
      .filter((s) => s.project === p.id && s.id !== 'notiz')
      .map((s) => ({ ...sampleDoc(s.id), id: s.id }));
  single.docs = [{ ...sampleDoc('notiz'), id: 'notiz' }];
  projects[0]!.terms = [
    { id: 'term-max', name: 'Max Fichtenau', category: 'person', mode: 'alias' },
    { id: 'term-nebel', name: 'Nebelgrat Werkstatt KG', category: 'org', mode: 'alias' },
    { id: 'term-faltkante', name: 'Kanzlei Faltkante', category: 'org', mode: 'keep' },
  ];
  const indexed = projects.map((p) => indexProject(p, []));
  const roles: [string, Entity['role']][] = [
    ['Lärchenbogen Technik GmbH', 'client'],
    ['Alva Fichtenau', 'representative'],
    ['Nebelgrat Werkstatt KG', 'opponent'],
  ];
  for (const [name, role] of roles) {
    const e = indexed[0]!.entities.find((x) => x.names.some((n) => n === name));
    if (e) e.role = role;
  }
  // Ausgangslage ohne vorherige Platzhalter: Register erst nach dem Setzen der Rollen vergeben.
  return { projects: withTaken(indexed.map((p) => ({ ...p, register: [] })), (p, taken) => indexProject(p, [], taken)), office: [], settings };
}
export function findTerm(text: string, name: string) {
  const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = name.trim().split(/\s+/u);
  if (!words[0]) return [];
  const expression = new RegExp(words.map(escape).join('\\s+'), 'giu'),
    hits: { start: number; end: number; text: string }[] = [];
  for (const match of text.matchAll(expression)) {
    const start = match.index!,
      end = start + match[0].length;
    if (
      (/[\p{L}\p{N}]/u.test(text[start - 1] ?? '') && /[\p{L}\p{N}]/u.test(match[0][0]!)) ||
      (/[\p{L}\p{N}]/u.test(text[end] ?? '') && /[\p{L}\p{N}]/u.test(match[0].at(-1)!))
    )
      continue;
    hits.push({ start, end, text: match[0] });
  }
  return hits;
}
// ponytail: einfache Betragsregel (EUR/€ vor oder nach der Zahl); Währungen ohne Symbol bleiben unerkannt.
const amountPattern =
  /(?<![\p{N}.,'])(?:(?:EUR|€)\s?\d{1,3}(?:[.'\u202f ]\d{3})*(?:,\d{2})?|\d{1,3}(?:[.'\u202f ]\d{3})*(?:,\d{2})?\s?(?:EUR|€))(?![\p{N}])/gu;
const cache = new WeakMap<object, Finding[]>();
function rules(page: Doc['pages'][number]): Finding[] {
  const saved = cache.get(page);
  if (saved) return saved;
  const text = page.lines.join('\n');
  const items: Finding[] = detectDeterministic(text).map((s) => ({
    ...s,
    category: category(s.type),
    sources: ['rule'],
  }));
  for (const m of text.matchAll(amountPattern))
    items.push({
      start: m.index!,
      end: m.index! + m[0].length,
      text: m[0],
      category: 'amount',
      sources: ['rule'],
    });
  cache.set(page, items);
  return items;
}
type KnownName = { name: string; category: Category; roster: boolean };
const projectCatalog = new WeakMap<Project, KnownName[]>();
function predictions(doc: Doc, model: Model, page: number) {
  const found = doc.modelResults?.[model]?.[page] ?? [];
  return desktop && model === 'gliner'
    ? rosterFindings(doc.pages[page]!.lines, found)
    : found;
}
function knownNames(p: Project) {
  const existing = projectCatalog.get(p);
  if (existing) return existing;
  const names = new Map<string, KnownName>();
  const add = (name: string, c: Category, roster = false) => {
    const k = normalize(name);
    const key = c + '/' + k;
    if (k.length >= 2 && k.length <= 600)
      names.set(key, { name, category: c, roster: roster && names.get(key)?.roster !== false });
  };
  for (const doc of p.docs)
    for (const [i, page] of doc.pages.entries()) {
      for (const h of rules(page)) if (h.category !== 'date' && h.category !== 'amount') add(h.text, h.category);
      for (const m of p.models) for (const h of predictions(doc, m, i))
        add(h.text, h.category, h.category === 'person' && h.sources.includes('rule'));
    }
  for (const e of p.entities)
    if (
      e.managed ||
      e.names.length > 1 ||
      e.discoveredBy?.some((source) => source === 'rule' || p.models.includes(source))
    )
      for (const n of e.names)
        add(n, e.category, e.category === 'person' && !e.managed && e.discoveredBy?.every(s => s === 'rule'));
  const list = [...names.values()];
  projectCatalog.set(p, list);
  return list;
}
const rank: Category[] = ['tax', 'bank', 'id', 'contact', 'amount', 'date', 'person', 'org', 'place', 'other'];
const own = (f: Finding) => f.sources.includes('manual') || f.sources.includes('area');
function findings(doc: Doc, page: number, p: Project, office: Term[]): Finding[] {
  const content = doc.pages[page]!,
    text = content.lines.join('\n');
  const found: Finding[] = [...rules(content)];
  for (const m of p.models) found.push(...predictions(doc, m, page));
  for (const [term, source] of [
    ...p.packs.flatMap((k) => regional[k]).map((x) => [x, 'region'] as const),
    ...[...office, ...p.terms].map((x) => [x, 'library'] as const),
  ]) {
    found.push(
      ...findTerm(text, term.name).map((span) => ({
        ...span,
        category: term.category,
        sources: [source] as Finding['sources'],
        ...(term.mode ? { preset: term.mode } : {}),
      })),
    );
  }
  const direct = new Set(found.map((h) => [h.start, h.end, h.category].join('/')));
  for (const term of knownNames(p))
    for (const s of findTerm(text, term.name))
      if (!direct.has([s.start, s.end, term.category].join('/')))
        found.push({
          ...s,
          category: term.category,
          sources: desktop && term.roster ? ['project', 'rule'] : ['project'],
        });
  // Organisationsregeln nach allen automatischen Quellen, vor eigenen Markierungen (die unverändert bleiben).
  const adjusted = organizationRules(text, found);
  found.splice(0, found.length, ...(desktop ? resolveRosterConflicts(adjusted) : adjusted));
  for (const [key, h] of Object.entries(doc.manual)) if (key.startsWith(page + '/')) found.push(h);
  const unique = new Map<string, Finding>();
  for (const h of found) {
    if (
      !Number.isInteger(h.start) ||
      !Number.isInteger(h.end) ||
      h.start < 0 ||
      h.end <= h.start ||
      text.slice(h.start, h.end) !== h.text
    )
      throw Error('offset');
    const key = [h.start, h.end, h.category].join('/');
    const prev = unique.get(key);
    unique.set(
      key,
      prev
        ? {
            ...prev,
            sources: [...new Set([...prev.sources, ...h.sources])],
            preset: prev.preset ?? h.preset,
            // Eigene Zuordnung (zuletzt eingereiht) gilt auch, wenn die Stelle schon erkannt war.
            ...((h.party ?? prev.party) ? { party: h.party ?? prev.party } : {}),
          }
        : { ...h },
    );
  }
  // U3: gleiche Spanne nur einmal (eigene Markierung, sonst spezifischste Kategorie),
  // vollständig enthaltene kürzere Treffer entfallen.
  const bySpan = new Map<string, Finding>();
  for (const h of unique.values()) {
    const k = h.start + '/' + h.end,
      prev = bySpan.get(k);
    if (!prev) bySpan.set(k, h);
    else {
      const winner =
        own(h) !== own(prev) ? (own(h) ? h : prev) : rank.indexOf(h.category) < rank.indexOf(prev.category) ? h : prev;
      bySpan.set(k, { ...winner, sources: [...new Set([...prev.sources, ...h.sources])] });
    }
  }
  const list = [...bySpan.values()];
  return list
    .filter(
      (f) =>
        own(f) ||
        !list.some((g) => g !== f && g.start <= f.start && g.end >= f.end && g.end - g.start > f.end - f.start),
    )
    .sort((a, b) => a.start - b.start || b.end - a.end);
}
function entityOf(es: Entity[], f: Finding) {
  const assigned = f.party ? es.find((e) => e.id === f.party) : undefined;
  if (assigned) return assigned;
  return es.find((e) => e.category === f.category && e.names.some((n) => normalize(n) === normalize(f.text)));
}
/** Platzhaltertexte der übrigen offenen Mappen (vergeben oder herausgegeben); sie werden hier nicht neu vergeben. */
export const labelsElsewhere = (projects: Project[], id: string) =>
  new Set(
    projects
      .filter((x) => x.id !== id)
      .flatMap((x) => [...x.register.map((r) => r.label), ...Object.keys(x.emitted ?? {})])
      .map(normalize),
  );
/** Alle Mappen nacheinander neu aufbauen; jede sieht die Platzhalter der übrigen (G-a). */
export const withTaken = (projects: Project[], f: (p: Project, taken: Set<string>) => Project) =>
  projects.reduce<Project[]>((done, pr, i) => [...done, f(pr, labelsElsewhere([...done, ...projects.slice(i + 1)], pr.id))], []);
/** Eigener Platzhalter im Dialog „Partei bearbeiten“: Grund, warum er nicht geht, sonst leer. */
export function aliasProblem(p: Project, projects: Project[], id: string, alias: string): '' | 'format' | 'taken' {
  if (!alias) return '';
  if (/[[\]\r\n]/.test(alias) || alias.length > 50) return 'format';
  const k = normalize(alias);
  return p.register.some((x) => x.entity !== id && normalize(x.label) === k) ||
    Object.keys(p.emitted ?? {}).some((l) => normalize(l) === k && !p.register.some((x) => x.label === l && x.entity === id)) ||
    labelsElsewhere(projects, p.id).has(k)
    ? 'taken'
    : '';
}
export function indexProject(project: Project, office: Term[], taken: Set<string> = new Set()): Project {
  const entities = project.entities.map((entity) => ({ ...entity })),
    p = { ...project, entities, register: [...(project.register ?? [])] };
  const used = new Map<string, Set<Lang>>(),
    neutral: [Entity, Lang][] = [];
  for (const d of p.docs)
    for (const [i] of d.pages.entries())
      for (const f of findings(d, i, p, office)) {
        const entity = entityOf(entities, f) ?? addEntity(entities, f.text, f.category, p.defaults, f.preset);
        // Nur Stellen, die in der neutralen Datei als Platzhalter erscheinen (nicht sichtbare oder geschwärzte).
        if (
          d.fileNames === 'neutral' &&
          named(entity) &&
          !f.sources.includes('area') &&
          modeOf(d, [i, f.start, f.end, f.category].join('/'), entity, f) === 'alias'
        )
          neutral.push([entity, langOf(d.language)]);
        const origins = f.sources.filter(
          (source): source is Model | 'rule' =>
            source === 'rule' || source === 'gliner' || (process.env.PSEUDODOC_DESKTOP !== '1' && source === 'bards'),
        );
        if (origins.some((origin) => !entity.discoveredBy?.includes(origin)))
          entity.discoveredBy = [...new Set([...(entity.discoveredBy ?? []), ...origins])].sort();
        used.set(entity.id, (used.get(entity.id) ?? new Set<Lang>()).add(langOf(d.language)));
        used.get(entity.id)!.add('DE').add('IT').add('EN');
      }
  // Platzhalter in Reihenfolge der Parteien vergeben, damit Buchstaben stabil und nachvollziehbar bleiben.
  for (const e of entities) for (const lang of used.get(e.id) ?? []) allocate(p.register, e, p, lang, taken);
  // Neutrale Datei-Platzhalter beim ersten Bedarf: für Namen in Dokumenten mit „Neutrale Platzhalter“. Im Rollenstil
  // zählen sie je Mappe ab 01 (G-5: Dateien an Dritte verraten keine weiteren Parteien); Überschneidungen mit
  // anderen offenen Mappen fängt die Rückführung ab („mehrdeutig“). Im Stil „Nummeriert“ gilt die Nummer der Partei.
  for (const [e, lang] of neutral)
    allocate(p.register, e, p, lang, p.labelStyle === 'number' ? taken : new Set(), true, neutralSig(e, p));
  return p;
}
/** Wirksamer Modus: einzelne Stelle vor Dokumentvorgabe vor Mappenvorgabe (Paket 2). */
/**
 * Wirksamer Modus: einzelne Stelle vor Dokumentvorgabe vor Kategorie-Auswahl beim Hinzufügen vor Mappenvorgabe.
 * Die Kategorie-Auswahl gilt nicht für ausdrücklich in der Mappe entschiedene Parteien und nicht für „Nie verändern“.
 */
export const modeOf = (doc: Doc, key: string, e: Entity, f?: Finding): Mode =>
  doc.choices[key] ??
  doc.partyModes?.[e.id] ??
  (doc.only && !e.managed && !(f?.preset === 'keep' && f.sources.includes('library'))
    ? doc.only.includes(f?.category ?? e.category)
      ? 'redact'
      : 'keep'
    : e.mode);
// Desktop vergibt eigene Platzhalter. Das dreisprachige Register des Prototyps
// ist dort ungenutzt und bei großen Tabellen besonders teuer.
export function desktopFindings(doc: Doc, pool: Project) {
  return doc.pages.flatMap((_, page) => findings(doc, page, pool, []).map((f) => ({ ...f, page })));
}
export function hitsFor(doc: Doc, p: Project, office: Term[]): Hit[] {
  const labels = new Map<string, Entity>();
  return doc.pages.flatMap((_, page) =>
    findings(doc, page, p, office).map((f) => {
      const e = entityOf(p.entities, f);
      if (!e) throw Error('entity');
      let shown = labels.get(e.id);
      if (!shown) {
        shown = { ...e, alias: placeholder(e, p, doc.language) };
        labels.set(e.id, shown);
      }
      const key = [page, f.start, f.end, f.category].join('/');
      // H3: Textstellen eines gezeichneten Bereichs werden immer entfernt; keine Entscheidung kann sie freigeben.
      if (f.sources.includes('area')) return { ...f, page, key, entity: shown, mode: 'redact' as const, explicit: false };
      return { ...f, page, key, entity: shown, mode: modeOf(doc, key, e, f), explicit: key in doc.choices };
    }),
  );
}
export interface Piece {
  start: number;
  end: number;
  text: string;
  mode: 'plain' | 'redact' | 'alias';
  label: string;
  keys: string[];
}
/** Überlappende wirksame Treffer zu Gruppen zusammenfassen (gemeinsame Regel für Ausgabe und Anzeige). */
export function overlapGroups(hits: Hit[]): Hit[][] {
  const active = hits.filter((h) => h.mode !== 'keep').sort((a, b) => a.start - b.start || b.end - a.end);
  const groups: Hit[][] = [];
  let limit = -1;
  for (const h of active) {
    if (h.start >= limit) {
      groups.push([]);
      limit = h.end;
    } else limit = Math.max(limit, h.end);
    groups.at(-1)!.push(h);
  }
  return groups;
}
/** Darf eine Gruppe als ein Platzhalter erscheinen? Liefert den Treffer, dessen Platzhalter gilt. */
export function aliasOf(group: Hit[]): Hit | undefined {
  const start = group[0]!.start,
    end = Math.max(...group.map((h) => h.end));
  const outer = group.find(
    (h) => h.start === start && h.end === end && (h.sources.includes('library') || h.sources.includes('manual')),
  );
  return group.every((h) => h.mode === 'alias') && (new Set(group.map((h) => h.entity.id)).size === 1 || outer)
    ? (outer ?? group[0])
    : undefined;
}
export function pieces(text: string, hits: Hit[]): Piece[] {
  const groups = overlapGroups(hits);
  const result: Piece[] = [];
  let next = 0;
  const plain = (end: number) => {
    if (end > next)
      result.push({ start: next, end, text: text.slice(next, end), mode: 'plain', label: '', keys: [] });
  };
  for (const group of groups) {
    const start = group[0]!.start,
      end = Math.max(...group.map((h) => h.end));
    plain(start);
    const shown = aliasOf(group);
    result.push({
      start,
      end,
      text: text.slice(start, end),
      mode: shown ? 'alias' : 'redact',
      label: shown ? '[' + shown.entity.alias + ']' : '',
      keys: group.map((h) => h.key),
    });
    next = end;
  }
  plain(text.length);
  return result;
}
/** B1: Vorschläge zur Zuordnung von Bezeichnungen derselben oder verschiedener Parteien. */
export type Suggestion =
  | { kind: 'merge'; key: string; a: Entity; b: Entity }
  | { kind: 'surname'; key: string; surname: string; count: number; candidates: Entity[] };
const stem = (name: string) =>
  normalize(name)
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
export function suggestions(p: Project, office: Term[]): Suggestion[] {
  const out: Suggestion[] = [];
  // Einträge „Nie verändern“ werden nie zum Zusammenführen vorgeschlagen; allgemeine Wörter zählen nicht als Stamm.
  const keep = new Set([...office, ...p.terms].filter((x) => x.mode === 'keep').map((x) => normalize(x.name)));
  const orgs = p.entities.filter((e) => e.category === 'org' && !e.names.some((n) => keep.has(normalize(n))));
  // ponytail: feste Liste allgemeiner Firmenköpfe DE/IT/EN; bei Bedarf über die Bibliothek („Nie verändern“) ergänzen.
  const general = new Set(
    (
      'kanzlei studio gesellschaft società societa firma gruppo gruppe büro ufficio agentur agenzia verein associazione ' +
      'stiftung fondazione rechtsanwälte rechtsanwalt anwälte steuerkanzlei steuerberatung steuerberater beratung ' +
      'notariat notar notaio legale avvocati associati commercialisti consulenza hotel gasthof albergo immobilien ' +
      'immobiliare bau costruzioni partners partner law firm office company group services consulting holding ' +
      'the and und di e der die das'
    ).split(' '),
  );
  const head = (n: string) => stem(n).find((w) => !general.has(w));
  for (const [i, a] of orgs.entries())
    for (const b of orgs.slice(i + 1)) {
      const key = 'merge/' + [a.id, b.id].sort().join('/');
      const sa = head(a.names[0]!),
        sb = head(b.names[0]!);
      if (sa && sa === sb && sa.length >= 5 && !p.dismissed.includes(key)) out.push({ kind: 'merge', key, a, b });
    }
  const persons = p.entities.filter((e) => e.category === 'person');
  const surnames = new Map<string, Entity[]>();
  for (const e of persons) {
    const parts = e.names[0]!.trim().split(/\s+/);
    const last = parts.at(-1)!;
    if (parts.length >= 2 && last.length >= 4) surnames.set(last, [...(surnames.get(last) ?? []), e]);
  }
  for (const [surname, candidates] of surnames) {
    const key = 'surname/' + normalize(surname);
    if (p.dismissed.includes(key) || p.entities.some((e) => e.names.some((n) => normalize(n) === normalize(surname))))
      continue;
    let count = 0;
    for (const d of p.docs) {
      const hits = hitsFor(d, p, office);
      for (const [i, page] of d.pages.entries()) {
        const text = page.lines.join('\n');
        for (const s of findTerm(text, surname))
          if (
            /^\p{Lu}/u.test(s.text) &&
            !hits.some((h) => h.page === i && h.start <= s.start && h.end >= s.end)
          )
            count++;
      }
    }
    if (count) out.push({ kind: 'surname', key, surname, count, candidates });
  }
  return out;
}
export function resolveSuggestion(
  pr: Project,
  s: Suggestion,
  accept: boolean,
  target?: Entity,
  office: Term[] = [],
): Project {
  if (!accept) return { ...pr, dismissed: [...pr.dismissed, s.key] };
  if (s.kind === 'merge') {
    const merged = absorb(pr, s.b.id, s.a.id, office);
    return {
      ...merged,
      entities: merged.entities
        .filter((e) => e.id !== s.b.id)
        .map((e) =>
          e.id === s.a.id
            ? { ...e, names: [...new Set([...e.names, ...s.b.names])], mode: strictest(s.a.mode, s.b.mode), managed: true }
            : e,
        ),
    };
  }
  if (!target) return pr;
  return {
    ...pr,
    entities: pr.entities.map((e) => (e.id === target.id ? { ...e, names: [...e.names, s.surname], managed: true } : e)),
  };
}
/** Registereinträge einer entfallenden Partei auf die verbleibende übertragen. */
export const transfer = (register: Placeholder[], from: string, to: string) =>
  register.map((x) => (x.entity === from ? { ...x, entity: to } : x));
const protection: Record<Mode, number> = { keep: 0, alias: 1, redact: 2 };
/** Schutzstärkerer Modus zweier Vorgaben (Schwärzen vor Pseudonym vor Sichtbar). */
export const strictest = (a: Mode, b: Mode) => (protection[a] >= protection[b] ? a : b);
/**
 * H2: Eine Partei geht in einer anderen auf. Platzhalter und eigene Zuordnungen werden übertragen. Weichen die
 * Vorgaben ab, gilt die schutzstärkere – nie wird eine bisher geschwärzte oder pseudonymisierte Stelle still sichtbar.
 * Die aufgehende Partei selbst entfernt der Aufrufer.
 */
export function absorb(pr: Project, from: string, to: string, _office: Term[] = []): Project {
  const a = pr.entities.find((e) => e.id === to),
    b = pr.entities.find((e) => e.id === from);
  return {
    ...pr,
    register: transfer(pr.register, from, to),
    docs: pr.docs.map((d) => {
      const pa = d.partyModes?.[to],
        pb = d.partyModes?.[from];
      const partyModes: Record<string, Mode> = Object.fromEntries(
        Object.entries(d.partyModes ?? {}).filter(([k]) => k !== from),
      );
      if ((pa || pb) && a && b) partyModes[to] = strictest(pa ?? a.mode, pb ?? b.mode);
      const manual = Object.fromEntries(
        Object.entries(d.manual).map(([k, m]) => [k, m.party === from ? { ...m, party: to } : m]),
      );
      return { ...d, partyModes, manual };
    }),
  };
}
/**
 * Dialog „Partei bearbeiten“: Schreibweisen und Platzhalter setzen. Parteien, deren letzte Schreibweise hierher wandert,
 * gehen auf (Register und Zuordnungen wandern mit). M-1: Wandern Schreibweisen aus einer anderen Partei hierher,
 * gilt die schutzstärkere Vorgabe.
 */
export function editParty(pr: Project, id: string, names: string[], alias: string, mode: Mode, office: Term[] = []): Project {
  const entity = pr.entities.find((e) => e.id === id);
  if (!entity) return pr;
  // G-4: Wer den aktuellen automatischen Platzhalter einträgt, behält ihn (kein stilles „… 2“).
  if (alias && !entity.customAlias && (['DE', 'IT', 'EN'] as const).some((l) => normalize(placeholder(entity, pr, l)) === normalize(alias)))
    alias = '';
  const keys = new Set(names.map(normalize)),
    others = pr.entities.filter((v) => v.id !== id && v.category === entity.category);
  const moved = others
    .filter((v) => v.names.every((n) => keys.has(normalize(n))))
    .reduce((acc, v) => absorb(acc, v.id, id, office), pr);
  const donors = others.filter((v) => v.names.some((n) => keys.has(normalize(n)))),
    strict = donors.reduce((m, v) => strictest(m, v.mode), mode);
  // MITTEL-1: Dokumentvorgaben teilweise abgebender Parteien gelten in ihrem Dokument schutzstärker weiter.
  const docs = moved.docs.map((d) => {
    const extra = donors.map((v) => d.partyModes?.[v.id]).filter((m): m is Mode => !!m);
    if (!extra.length) return d;
    return { ...d, partyModes: { ...d.partyModes, [id]: extra.reduce(strictest, d.partyModes?.[id] ?? strict) } };
  });
  const edited = {
    ...moved,
    docs,
    entities: pr.entities.flatMap((v) => {
      if (v.id === id)
        // G-1: ohne eigenen Platzhalter kein Feld „customAlias: false“ (so wie nach dem Sichern).
        return [{ ...without(v, 'customAlias'), ...(alias ? { alias, customAlias: true } : {}), names, managed: true, mode: strict }];
      if (v.category !== entity.category) return [v];
      const rest = v.names.filter((n) => !keys.has(normalize(n)));
      return rest.length ? [{ ...v, names: rest }] : [];
    }),
  };
  // M-1 (sechste Prüfung): Gleicht der eigene Platzhalter der unsichtbaren internen Kennung einer anderen Partei,
  // erhält diese eine neue Kennung; Kennungen bleiben eindeutig und die Mappe sicherbar.
  if (alias) {
    const used = new Set(edited.entities.map((v) => normalize(v.alias)));
    edited.entities = edited.entities.map((v) => {
      if (v.id === id || v.customAlias || normalize(v.alias) !== normalize(alias)) return v;
      let i = 1;
      while (used.has(normalize(prefixes[v.category][0] + ' ' + String(i).padStart(2, '0')))) i++;
      const fresh = prefixes[v.category][0] + ' ' + String(i).padStart(2, '0');
      used.add(normalize(fresh));
      return { ...v, alias: fresh };
    });
  }
  // Entfernte Schreibweisen werden eigene Parteien mit dem bisherigen Schutz.
  const removed = entity.names.filter((n) => !keys.has(normalize(n)));
  return removed.length ? detach(edited, entity, removed) : edited;
}
const without = <T extends object, K extends keyof T>(o: T, k: K): Omit<T, K> => {
  const { [k]: _drop, ...rest } = o;
  return rest;
};
/**
 * MITTEL-1: Schreibweisen einer Partei als eigene Parteien führen („Variante abtrennen“). Sie behalten den Modus und
 * die Dokumentvorgaben der bisherigen Partei, statt still auf die Vorbelegung der Kategorie zu fallen.
 */
export function detach(pr: Project, from: Entity, names: string[]): Project {
  const gone = new Set(names.map(normalize)),
    entities = pr.entities.map((e) => (e.id === from.id ? { ...e, names: e.names.filter((n) => !gone.has(normalize(n))) } : e));
  const created = names.map((name) => Object.assign(addEntity(entities, name, from.category, undefined, from.mode), { managed: true }));
  return {
    ...pr,
    entities,
    docs: pr.docs.map((d) => {
      const m = d.partyModes?.[from.id];
      return m ? { ...d, partyModes: { ...d.partyModes, ...Object.fromEntries(created.map((c) => [c.id, m])) } } : d;
    }),
  };
}
/** Verlaufsstand für Rückgängig/Wiederholen (Entscheidungen aller Dokumente, Parteien und Platzhalter). */
export type Snap = Pick<Project, 'docs' | 'entities' | 'dismissed' | 'register' | 'emitted' | 'aiDates'>;
/**
 * H-A.1: Verlaufsstand anwenden. Das Register verliert keine Einträge; Einträge aus dem Verlaufsstand gelten wieder
 * für ihre damalige Partei. Ging ein Platzhalter seitdem hinaus, behält er die gewachsenen Schreibweisen, damit die
 * Partei für neuen Text einen neuen Platzhalter erhält. Herausgegebene Stellen bleiben unverändert.
 */
export const rewind = (pr: Project, s: Snap): Project => ({
  ...pr,
  entities: s.entities,
  dismissed: s.dismissed,
  aiDates: s.aiDates,
  register: pr.register.map((x) => {
    const old = s.register.find((y) => y.label === x.label && y.lang === x.lang);
    if (!old) {
      // Ein Platzhaltertext gehört immer einer Partei: spätere Einträge folgen dem Eintrag aus dem Verlaufsstand.
      const owner = s.register.find((y) => normalize(y.label) === normalize(x.label));
      return owner && owner.entity !== x.entity ? { ...x, entity: owner.entity } : x;
    }
    const sent = (s.emitted?.[x.label]?.length ?? 0) !== (pr.emitted?.[x.label]?.length ?? 0);
    return sent ? { ...old, names: [...new Map([...(old.names ?? []), ...(x.names ?? [])].map((n) => [normalize(n), n])).values()] } : old;
  }),
  docs: pr.docs.map((d) => {
    const old = s.docs.find((x) => x.id === d.id);
    return old ? { ...d, choices: old.choices, manual: old.manual, areas: old.areas, partyModes: old.partyModes, fileNames: old.fileNames } : d;
  }),
});
/**
 * Kategorie aller Stellen einer Partei im Dokument ändern. M-2: Der bisher wirksame Modus gilt an der neuen Stelle
 * weiter (als Einzelentscheidung). M-3: Die Herkunft „Bereich“ bleibt erhalten, auch über mehrere Wechsel.
 */
export function recategorized(d: Doc, own: Hit[], category: Category): Doc {
  const manual = { ...d.manual },
    choices = { ...d.choices };
  for (const x of own) {
    const k = [x.page, x.start, x.end, category].join('/');
    const sources = [...new Set<Source>(['manual', ...x.sources.filter((v) => v === 'area'), ...(d.manual[k]?.sources ?? [])])];
    manual[k] = { start: x.start, end: x.end, text: x.text, category, sources };
    choices[k] = x.mode;
  }
  return { ...d, manual, choices };
}
/** H-B: Original nach „Mappe öffnen“ zuordnen. Alle Entscheidungen und der Exportstand des Dokuments bleiben. */
export const relinked = (d: Doc, incoming: Doc): Doc => ({
  ...incoming,
  id: d.id,
  choices: d.choices,
  manual: d.manual,
  areas: d.areas,
  partyModes: d.partyModes,
  only: d.only,
  fileNames: d.fileNames,
  exportSig: d.exportSig,
  lastExport: d.lastExport,
});

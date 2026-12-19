import { sampleDoc } from './recognition';
import { categories, defaultModes, normalize, roles, uuid, type Area, type Category, type Doc, type Placeholder, type Entity, type Finding, type Project, type Term } from './types';
const header = new TextEncoder().encode('PDPRO01\n');
const modes = ['alias', 'redact', 'keep'],
  cats: string[] = categories,
  roleKeys: string[] = roles,
  regions = ['south', 'italy', 'north'];
function check(value: unknown): asserts value {
  if (!value) throw Error('vault');
}
const isString = (v: unknown, n = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= n;
const list = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max;
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
export function projectRecord(p: Project) {
  return {
    schema: 1,
    type: 'project',
    project: {
      id: p.id,
      name: p.name,
      ref: p.ref,
      region: p.region,
      color: p.color,
      pinned: p.pinned,
      entities: p.entities,
      terms: p.terms,
      models: p.models,
      packs: p.packs,
      single: p.single === true,
      defaults: p.defaults,
      labelStyle: p.labelStyle,
      dismissed: p.dismissed,
      register: p.register,
      emitted: p.emitted ?? {},
      aiDates: p.aiDates === true,
      docs: p.docs.map((d) => ({
        id: d.id,
        name: d.name,
        format: d.format,
        language: d.language,
        sample: d.sample,
        hash: d.hash,
        choices: d.choices,
        manual: d.manual,
        areas: d.areas ?? [],
        ...(d.only ? { only: d.only } : {}),
        partyModes: d.partyModes ?? {},
        fileNames: d.fileNames ?? 'redact',
        lastExport: d.lastExport,
        exportSig: d.exportSig,
      })),
    },
  };
}
export function comparable(project: Project) {
  // In JSON-Objekten hat die Einfügereihenfolge der Schlüssel keine fachliche Bedeutung.
  // Herausgegebene Stellen wachsen schon durch Anzeigen; sie unterscheiden keine Fassung. Verglichen wird in der Form
  // nach Sichern und Öffnen, damit Darstellungsunterschiede (z. B. fehlende statt falscher Felder) nicht zählen.
  let record: unknown = projectRecord({ ...project, emitted: {} });
  try {
    record = projectRecord(restore(record));
  } catch {
    // Nicht sicherbarer Stand: roh vergleichen.
  }
  return JSON.stringify(record, (_key, value) =>
    object(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]]),
        )
      : value,
  );
}
async function key(pass: string, salt: Uint8Array) {
  check(pass.length >= 10 && pass.length <= 256);
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations: 600000 },
    k,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function seal(value: unknown, pass: string) {
  const plain = new TextEncoder().encode(JSON.stringify(value));
  check(plain.length <= 3_000_000);
  // Speichern und Öffnen verwenden für jede erfolgreich erzeugte Datei dasselbe Schema.
  check(object(value) && value.schema === 1);
  if (value.type === 'project') restore(value);
  else {
    check(value.type === 'library');
    readTerms(value.terms, true);
  }
  return sealPayload(plain,pass,header);
}
export async function sealPayload(plain: Uint8Array<ArrayBuffer>,pass:string,header:Uint8Array<ArrayBuffer>){
  check(header.length===8);
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: header },
      await key(pass, salt),
      plain,
    ),
  );
  const file = new Uint8Array(header.length + 28 + body.length);
  file.set(header);
  file.set(salt, 8);
  file.set(iv, 24);
  file.set(body, 36);
  return file;
}
export async function unseal(file: File, pass: string): Promise<unknown> {
  return openPayload(file,pass,header,3_000_000);
}
export async function openPayload(file:File,pass:string,header:Uint8Array<ArrayBuffer>,limit:number):Promise<unknown>{
  check(header.length===8 && file.size >= 52 && file.size <= limit+52);
  const bytes = new Uint8Array(await file.arrayBuffer());
  check(header.every((n, i) => bytes[i] === n));
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(24, 36), additionalData: header },
    await key(pass, bytes.slice(8, 24)),
    bytes.slice(36),
  );
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
}
export function readTerms(input: unknown, preserveIds = false): Term[] {
  check(list(input, 1000));
  const terms = input.map((v) => {
    check(object(v) && isString(v.name, 100) && cats.includes(String(v.category)));
    if (preserveIds) check(isString(v.id, 80));
    return {
      id: preserveIds ? String(v.id) : uuid(),
      name: String(v.name),
      category: v.category as Term['category'],
      ...(modes.includes(String(v.mode)) ? { mode: v.mode as Term['mode'] } : {}),
    };
  });
  check(new Set(terms.map((t) => t.id)).size === terms.length);
  return terms;
}
export function restore(value: unknown): Project {
  check(object(value) && value.type === 'project' && value.schema === 1 && object(value.project));
  const p = value.project;
  check(
    isString(p.id, 80) &&
      isString(p.name, 100) &&
      typeof p.ref === 'string' &&
      p.ref.length <= 60 &&
      regions.includes(String(p.region)) &&
      ['lime', 'violet', 'apricot'].includes(String(p.color)),
  );
  check(
    list(p.models, 2) &&
      p.models.length > 0 &&
      p.models.every((m) => m === 'gliner' || (process.env.PSEUDODOC_DESKTOP !== '1' && m === 'bards')) &&
      list(p.packs, 3) &&
      p.packs.every((k) => regions.includes(String(k))),
  );
  check(list(p.entities, 3000) && list(p.docs, 300));
  const entities: Entity[] = p.entities.map((v) => {
    check(
      object(v) &&
        isString(v.id, 80) &&
        cats.includes(String(v.category)) &&
        modes.includes(String(v.mode)) &&
        isString(v.alias, 50) &&
        list(v.names, 60) &&
        v.names.length &&
        v.names.every((n) => isString(n, 600)),
    );
    check(
      v.discoveredBy === undefined ||
        (list(v.discoveredBy, 3) &&
          v.discoveredBy.every((s) => s === 'rule' || s === 'gliner' || (process.env.PSEUDODOC_DESKTOP !== '1' && s === 'bards'))),
    );
    return {
      id: String(v.id),
      ...(v.discoveredBy ? { discoveredBy: v.discoveredBy as Entity['discoveredBy'] } : {}),
      category: v.category as Entity['category'],
      mode: v.mode as Entity['mode'],
      alias: String(v.alias),
      names: v.names as string[],
      ...(v.managed === true ? { managed: true } : {}),
      ...(v.customAlias === true ? { customAlias: true } : {}),
      ...(typeof v.role === 'string' && roleKeys.includes(v.role) ? { role: v.role as Entity['role'] } : {}),
    };
  });
  check(
    new Set(entities.map((e) => e.id)).size === entities.length &&
      new Set(entities.map((e) => normalize(e.alias))).size === entities.length,
  );
  const docs: Doc[] = p.docs.map((v) => {
    check(
      object(v) &&
        isString(v.id, 80) &&
        isString(v.name, 1024) &&
        ['PDF', 'DOCX'].includes(String(v.format)) &&
        isString(v.language, 12),
    );
    check(
      object(v.choices) &&
        Object.keys(v.choices).length <= 10000 &&
        Object.entries(v.choices).every(
          ([k, m]) =>
            /^\d+\/\d+\/\d+\/(person|org|place|contact|id|tax|bank|date|amount|other)$/.test(k) && modes.includes(String(m)),
        ),
    );
    check(object(v.manual) && Object.keys(v.manual).length <= 2000);
    const manual: Record<string, Finding> = {};
    for (const [k, m] of Object.entries(v.manual)) {
      check(
        object(m) &&
          /^\d+\/\d+\/\d+\/(person|org|place|contact|id|tax|bank|date|amount|other)$/.test(k) &&
          isString(m.text, 600) &&
          cats.includes(String(m.category)) &&
          Number.isSafeInteger(m.start) &&
          Number.isSafeInteger(m.end),
      );
      const [page, start, end, cat] = k.split('/');
      check(
        Number(page) < 100 &&
          Number(start) === m.start &&
          Number(end) === m.end &&
          cat === m.category &&
          Number(end) - Number(start) === String(m.text).length,
      );
      manual[k] = {
        start: Number(start),
        end: Number(end),
        text: String(m.text),
        category: m.category as Finding['category'],
        sources: Array.isArray(m.sources) && m.sources.includes('area')
          ? m.sources.includes('manual') ? ['manual', 'area'] : ['area']
          : ['manual'],
        ...(typeof m.party === 'string' && entities.some((e) => e.id === m.party) ? { party: m.party } : {}),
      };
    }
    const d: Doc = v.sample
      ? { ...sampleDoc(String(v.sample)), language: String(v.language) }
      : {
          id: '',
          name: '',
          format: v.format as Doc['format'],
          language: String(v.language),
          pages: [],
          choices: {},
          manual: {},
          imported: true,
          attached: false,
          protectedExport: false,
        };
    if (v.sample) {
      check(d.hash === v.hash);
      for (const [k, m] of Object.entries(manual))
        check(d.pages[Number(k.split('/')[0])]?.lines.join('\n').slice(m.start, m.end) === m.text);
    }
    if (!v.sample) {
      check(typeof v.hash === 'string' && /^[a-f0-9]{64}$/.test(v.hash));
      d.hash = v.hash;
    }
    check(d.format === v.format);
    return {
      ...d,
      id: String(v.id),
      name: String(v.name),
      choices: v.choices as Doc['choices'],
      manual,
      areas: readAreas(v.areas, manual),
      partyModes: readPartyModes(v.partyModes, entities),
      ...(v.only === undefined ? {} : { only: readOnly(v.only) }),
      fileNames: v.fileNames === 'neutral' || v.fileNames === 'role' ? v.fileNames : 'redact',
      lastExport: typeof v.lastExport === 'string' && v.lastExport.length <= 40 ? v.lastExport : undefined,
      exportSig: typeof v.exportSig === 'string' && v.exportSig.length <= 40 ? v.exportSig : undefined,
    };
  });
  check(new Set(docs.map((d) => d.id)).size === docs.length);
  const register = readRegister(p.register);
  return {
    id: String(p.id),
    name: String(p.name),
    ref: p.ref,
    region: p.region as Project['region'],
    color: p.color as Project['color'],
    pinned: p.pinned === true,
    docs,
    entities,
    terms: readTerms(p.terms, true),
    models: [...new Set(p.models)] as Project['models'],
    packs: [...new Set(p.packs)] as Project['packs'],
    ...(p.single === true ? { single: true } : {}),
    defaults: Object.fromEntries(
      categories.map((c) => {
        const m = object(p.defaults) ? String(p.defaults[c]) : '';
        return [c, modes.includes(m) ? m : defaultModes[c]];
      }),
    ) as Project['defaults'],
    labelStyle: p.labelStyle === 'number' ? 'number' : 'role',
    dismissed: list(p.dismissed, 500) ? p.dismissed.filter((k): k is string => isString(k, 200)) : [],
    register,
    emitted: readEmitted(p.emitted),
    ...(p.aiDates === true ? { aiDates: true } : {}),
    lastOpened: Date.now(),
  };
}
function readAreas(input: unknown, manual: Record<string, Finding>): Area[] {
  if (input === undefined) return [];
  check(list(input, 200));
  return input.map((a) => {
    const unit = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
    check(
      object(a) &&
        isString(a.id, 80) &&
        Number.isSafeInteger(a.page) &&
        [a.x, a.y, a.w, a.h].every(unit) &&
        list(a.keys, 200) &&
        a.keys.every((k) => typeof k === 'string' && k in manual),
    );
    return {
      id: String(a.id),
      page: Number(a.page),
      x: Number(a.x),
      y: Number(a.y),
      w: Number(a.w),
      h: Number(a.h),
      keys: a.keys as string[],
    };
  });
}
/** Platzhalterregister: ältere Sicherungen ohne Register bleiben ladbar. */
function readRegister(input: unknown): Placeholder[] {
  if (input === undefined) return [];
  check(list(input, 20000));
  const owner = new Map<string, string>();
  return input.map((x) => {
    check(
      object(x) &&
        isString(x.label, 60) &&
        isString(x.entity, 80) &&
        ['DE', 'IT', 'EN'].includes(String(x.lang)) &&
        typeof x.sig === 'string' &&
        x.sig.length <= 120,
    );
    const k = normalize(String(x.label));
    // Ein Platzhalter gehört immer genau einer Partei.
    check(!owner.has(k) || owner.get(k) === x.entity);
    owner.set(k, String(x.entity));
    // G-1: Schreibweisen wachsen beim Zusammenführen; zu viele oder ungültige weisen die Datei ab statt still zu kürzen.
    if (x.names !== undefined) check(list(x.names, 2000) && x.names.every((n) => isString(n, 600)));
    const names = x.names === undefined ? {} : { names: (x.names as string[]).map(String) };
    return { label: String(x.label), entity: String(x.entity), lang: x.lang as Placeholder['lang'], sig: String(x.sig), ...names };
  });
}
/** H1: herausgegebene Stellen je Platzhalter („Dokument#Seite/Start/Ende/Kategorie“). */
function readEmitted(input: unknown): Record<string, string[]> {
  if (input === undefined) return {};
  check(object(input) && Object.keys(input).length <= 20000);
  let total = 0;
  // Auch nicht registrierte Platzhalter (etwa aus älteren Sicherungen) behalten ihre Stellen.
  return Object.fromEntries(
    Object.entries(input).map(([label, spots]) => {
      check(label.length >= 1 && label.length <= 60 && !/[[\]\r\n]/.test(label) && list(spots, 20000));
      total += spots.length;
      check(total <= 200000 && spots.every((x) => typeof x === 'string' && /^[^#]{1,80}#\d{1,4}\/\d{1,7}\/\d{1,7}\/[a-z]{2,10}$/.test(x)));
      return [label, spots as string[]];
    }),
  );
}
/** Kategorie-Auswahl beim Hinzufügen: nur bekannte Kategorien, jede höchstens einmal. */
function readOnly(input: unknown): Category[] {
  check(list(input, categories.length) && input.every((c) => categories.includes(c as Category)));
  return [...new Set(input as Category[])];
}
function readPartyModes(input: unknown, entities: Entity[]): Record<string, Entity['mode']> {
  if (input === undefined) return {};
  check(object(input) && Object.keys(input).length <= 3000);
  // Vorgaben zu nicht mehr vorhandenen Parteien sind wirkungslos und werden beim Laden verworfen.
  return Object.fromEntries(
    Object.entries(input).flatMap(([k, m]) => {
      check(modes.includes(String(m)));
      return entities.some((e) => e.id === k) ? [[k, m as Entity['mode']]] : [];
    }),
  );
}

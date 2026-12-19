import { readTerms, restore, openPayload, sealPayload, unseal } from '../../pro/src/vault';
import { categories, uuid, normalize, type Locale, type Term } from '../../pro/src/types';
import { digest } from '../../pro/src/files';
import {
  assign,
  createMark,
  catalog,
  folder,
  inspect,
  isCategory,
  manual,
  modes,
  spanText,
  type Entry,
  type Folder,
  type Rules,
  type Origin,
} from './core';
import { pdfKeys } from './output';

const header = new TextEncoder().encode('PDPRO02\n');
const limit = 70000000;
function check(condition: unknown): asserts condition {
  if (!condition) throw Error('archive');
}
function encode(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
export async function archive(p: Folder, pass: string, only?: Entry) {
  const selected = only ? [only] : p.docs;
  check(
    p.name.length <= 260 &&
      selected.every((d) => d.name.length <= 256) &&
      selected.length <= 20 &&
      selected.reduce((sum, d) => sum + d.raw.length, 0) <= 40000000,
  );
  const docs = selected.map((d) => {
    check(d.attached && !d.failure);
    return {
      name: d.name,
      raw: encode(d.raw),
      hash: d.hash,
      scheme: d.scheme,
      areas: d.areas,
      marks: d.marks.map(({ page, start, end, category, mode, origin, entity, fragment }) => ({
        page,
        start,
        end,
        category,
        mode,
        origin,
        fragment,
        alias: entity.alias,
      })),
    };
  });
  const terms = only
    ? p.terms.filter((term) =>
        only.pages.some((pg) => normalize(pg.lines.join(' ')).includes(normalize(term.name))),
      )
    : p.terms;
  const plain = new TextEncoder().encode(
    JSON.stringify({
      version: 2,
      language: p.language,
      name: only ? only.name : p.name,
      serial: only ? undefined : p.serial,
      terms,
      docs,
    }),
  );
  check(plain.length <= limit);
  return sealPayload(plain, pass, header);
}
export async function importArchive(
  file: File,
  pass: string,
  lang: Locale,
  scheme: Rules,
  office: Term[],
  originals?: File[],
) {
  if (new TextDecoder().decode(await file.slice(0, 8).arrayBuffer()) === 'PDPRO01\n') {
    // Ursprüngliche Modellangaben sind im alten Format reine Herkunftsdaten.
    // Keine historischen Quellen als ausführbares Modell oder neue Treffer übernehmen.
    const record = (await unseal(file, pass)) as {
      project: { models: unknown[]; entities: { discoveredBy?: unknown[] }[] };
    };
    const legacy = record.project;
    check(
      Array.isArray(legacy.models) &&
        legacy.models.length > 0 &&
        legacy.models.length <= 2 &&
        legacy.models.every((x) => typeof x === 'string' && x.length <= 50),
    );
    legacy.models = ['gliner'];
    check(Array.isArray(legacy.entities) && legacy.entities.length <= 3000);
    for (const e of legacy.entities)
      if (e.discoveredBy !== undefined) {
        check(
          Array.isArray(e.discoveredBy) &&
            e.discoveredBy.length <= 3 &&
            e.discoveredBy.every((x) => typeof x === 'string' && x.length <= 50),
        );
        e.discoveredBy = e.discoveredBy.filter((x) => x === 'gliner' || x === 'rule');
      }
    const old = restore(record);
    if (!originals) throw Error('legacy');
    const p = folder(old.name, lang);
    p.terms = old.terms;
    check(originals.length <= 20 && originals.reduce((n, x) => n + x.size, 0) <= 40000000);
    const blobs = await Promise.all(originals.map(async (x) => new Uint8Array(await x.arrayBuffer())));
    const fingerprints = await Promise.all(blobs.map(digest));
    for (const prior of old.docs) {
      const raw = blobs[fingerprints.indexOf(prior.hash || '')];
      if (!raw) throw Error('legacy');
      p.docs.push(await inspect({ name: prior.name, bytes: raw }, scheme));
    }
    assign(p, p.docs, office, scheme);
    for (const [i, d] of p.docs.entries()) {
      const prior = old.docs[i]!;
      const choices = { ...prior.choices };
      for (const [k, m] of Object.entries(prior.manual)) {
        const page = Number(k.split('/')[0]);
        check(spanText(d, { page, start: m.start, end: m.end }) === m.text);
        choices[k] ??= m.sources.includes('area')
          ? 'redact'
          : scheme.profile === 'custom'
            ? scheme.custom[m.category]
            : scheme.profile;
      }
      for (const [k, v] of Object.entries(choices)) {
        const [page, start, end, c] = k.split('/');
        if (
          !isCategory(c) ||
          !d.pages[+page!] ||
          +end! <= +start! ||
          +end! > d.pages[+page!]!.lines.join('\n').length
        )
          throw Error('legacy');
        Object.assign(d, manual(p, d, [{ page: +page!, start: +start!, end: +end! }], c, v));
      }
      d.areas = (prior.areas ?? []).map((a) => ({ ...a, keys: pdfKeys(d.pages[a.page]!, a) }));
    }
    return p;
  }
  const data = (await openPayload(file, pass, header, limit)) as {
    version: number;
    name: string;
    language: Locale;
    terms: Term[];
    serial: Folder['serial'];
    docs: Array<{
      raw: string;
      name: string;
      hash: string;
      areas: Entry['areas'];
      scheme: Rules;
      marks: Array<{
        page: number;
        start: number;
        end: number;
        category: Term['category'];
        mode: NonNullable<Term['mode']>;
        origin: Origin;
        fragment?: boolean;
        alias: string;
      }>;
    }>;
  };
  check(
    data.version === 2 &&
      typeof data.name === 'string' &&
      data.name.length <= 260 &&
      Array.isArray(data.docs) &&
      data.docs.length <= 20 &&
      ['de', 'it', 'en'].includes(data.language),
  );
  const p = folder(data.name, data.language);
  p.terms = readTerms(data.terms);
  let total = 0;
  const known = catalog(p);
  const reconstruct = { ...p, serial: {} };
  for (const saved of data.docs) {
    check(
      typeof saved.raw === 'string' &&
        saved.raw.length <= 13333336 &&
        typeof saved.name === 'string' &&
        saved.name.length <= 256 &&
        !saved.name.includes('/'),
    );
    const raw = Uint8Array.from(atob(saved.raw), (c) => c.charCodeAt(0));
    check((total += raw.length) <= 40000000 && (await digest(raw)) === saved.hash);
    check(
      ['alias', 'redact', 'custom'].includes(saved.scheme.profile) &&
        ['role', 'number'].includes(saved.scheme.style) &&
        categories.every((c) => modes.includes(saved.scheme.custom[c])),
    );
    const d = await inspect({ bytes: raw, name: saved.name }, saved.scheme);
    check(Array.isArray(saved.marks) && saved.marks.length <= 60000);
    let last = -1,
      stop = 0;
    for (const m of saved.marks) {
      check(
        Number.isInteger(m.page) &&
          Number.isInteger(m.start) &&
          Number.isInteger(m.end) &&
          m.page >= last &&
          (m.page !== last || m.start >= stop) &&
          m.start >= 0 &&
          m.end > m.start &&
          spanText(d, m).length === m.end - m.start,
      );
      check(
        isCategory(m.category) &&
          modes.includes(m.mode) &&
          ['global', 'project', 'manual', 'rule', 'gliner'].includes(m.origin) &&
          (m.fragment === undefined || typeof m.fragment === 'boolean') &&
          typeof m.alias === 'string' &&
          /^[\p{L}\d. -]{1,100}$/u.test(m.alias),
      );
      const mark = createMark(reconstruct, d, m, m.category, m.mode, m.origin, m.fragment ? new Map() : known);
      if (m.fragment) mark.fragment = true;
      mark.entity.alias = m.alias;
      d.marks.push(mark);
      last = m.page;
      stop = m.end;
      const ending = m.alias.split(' ').pop()!;
      const serial = /^\d+$/.test(ending)
        ? Number(ending)
        : Array.from(ending).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
      check(Number.isInteger(serial) && serial > 0 && serial < 10000000);
      p.serial[m.category] = Math.max(p.serial[m.category] ?? 0, serial);
    }
    check(Array.isArray(saved.areas) && saved.areas.length <= 512);
    for (const a of saved.areas) {
      check(
        d.pages[a.page] &&
          Number.isInteger(a.page) &&
          [a.x, a.y, a.w, a.h].every((n) => Number.isFinite(n) && n >= 0) &&
          a.w > 0 &&
          a.h > 0 &&
          a.x + a.w <= 1.00001 &&
          a.y + a.h <= 1.00001,
      );
      if (d.format === 'PDF') a.keys = pdfKeys(d.pages[a.page]!, a);
      else {
        check(Array.isArray(a.keys) && a.keys.length <= 2000);
        check(a.keys.length || a.image);
        if (a.image)
          check(
            typeof a.image === 'string' &&
              a.crop &&
              [a.crop.x, a.crop.y, a.crop.w, a.crop.h].every((n) => Number.isFinite(n) && n >= 0) &&
              a.crop.w > 0 &&
              a.crop.h > 0 &&
              a.crop.x + a.crop.w <= 1.00001 &&
              a.crop.y + a.crop.h <= 1.00001,
          );
        for (const k of a.keys) {
          const [pg, from, to] = k.split('/').map(Number);
          check(
            pg === a.page &&
              Number.isInteger(from) &&
              Number.isInteger(to) &&
              from! >= 0 &&
              to! > from! &&
              to! <= d.pages[a.page]!.lines.join('\n').length,
          );
        }
      }
      d.areas.push({ ...a, id: uuid() });
    }
    p.docs.push(d);
  }
  for (const c of categories) {
    const n = data.serial?.[c] ?? 0;
    check(Number.isSafeInteger(n) && n >= 0 && n <= 10000000);
    p.serial[c] = Math.max(n, p.serial[c] ?? 0);
  }
  return p;
}

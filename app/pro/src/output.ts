import { expectedLines } from './layout';
import { aliasOf, findTerm, hitsFor, neutralLabel, overlapGroups, suggestions } from './recognition';
import {
  langOf,
  normalize,
  type Category,
  type Doc,
  type Entity,
  type Hit,
  type Lang,
  type Mode,
  type Project,
  type Term,
} from './types';

const named = (h: Hit) => h.entity.category === 'person' || h.entity.category === 'org';
/**
 * Paket 3: Treffer der Datei für Dritte. Namen (Personen, Organisationen) mit Pseudonym werden je nach
 * Wahl geschwärzt, neutral oder mit Rolle ausgegeben. Speist Ergebnisansicht, Dialog, Export und Endprüfung.
 */
export function fileHits(doc: Doc, hits: Hit[], p: Project): Hit[] {
  const profile = doc.fileNames ?? 'redact';
  if (profile === 'role') return hits;
  const labels = new Map<string, string>(),
    label = (h: Hit) => labels.get(h.entity.id) ?? labels.set(h.entity.id, neutralLabel(h.entity, p, doc.language)).get(h.entity.id)!;
  return hits.map((h) =>
    h.mode !== 'alias' || !named(h)
      ? h
      : profile === 'redact'
        ? { ...h, mode: 'redact' as const }
        : { ...h, entity: { ...h.entity, alias: label(h) } },
  );
}
/** Paket 4: wirksamer Modus je Stelle. Ein durch Überlappung unterdrücktes Pseudonym zählt als geschwärzt. */
export function effective(hits: Hit[]) {
  const out = new Map<string, { mode: Mode; overlapped: boolean }>();
  for (const h of hits) out.set(h.key, { mode: h.mode, overlapped: false });
  for (const page of new Set(hits.map((h) => h.page)))
    for (const group of overlapGroups(hits.filter((h) => h.page === page)))
      if (!aliasOf(group))
        for (const h of group) if (h.mode === 'alias') out.set(h.key, { mode: 'redact', overlapped: true });
  return out;
}
/** Bibliothekseintrag „Nie verändern“. */
export const never = (h: Hit) => h.preset === 'keep' && h.sources.includes('library');
/** Paket 2: Sammelaktion je Kategorie im Dokument; liefert betroffene Parteien und unveränderte Stellen. */
export function bulkPlan(hits: Hit[], c: Category) {
  const targets = hits.filter((h) => h.category === c),
    skip = new Set(targets.filter(never).map((h) => h.entity.id));
  return {
    ids: [...new Set(targets.map((h) => h.entity.id))].filter((id) => !skip.has(id)),
    explicit: targets.filter((h) => h.explicit).length,
    never: skip.size,
  };
}
/**
 * Mehrere Kategorien auf einmal schwärzen, in einem Dokument (Dokumentvorgabe) oder in allen Dokumenten der Mappe
 * (Mappenvorgabe; Dokumentvorgaben dieser Parteien entfallen). Einzeln entschiedene Stellen und Einträge
 * „Nie verändern“ bleiben unverändert. Schwärzen ist die schutzstärkste Wahl; keine Stelle wird dadurch sichtbarer.
 */
export function redactCategories(pr: Project, cats: Category[], office: Term[], docId?: string) {
  const wanted = new Set(cats),
    targets: Hit[] = [];
  for (const d of pr.docs.filter((x) => !docId || x.id === docId)) {
    try {
      targets.push(...hitsFor(d, pr, office).filter((h) => wanted.has(h.category)));
    } catch {
      // Dokument ohne auswertbare Erkennung: nichts zu ändern.
    }
  }
  const skip = new Set(targets.filter(never).map((h) => h.entity.id)),
    ids = new Set(targets.map((h) => h.entity.id).filter((id) => !skip.has(id))),
    open = targets.filter((h) => !skip.has(h.entity.id) && h.mode !== 'redact');
  const project: Project = docId
    ? {
        ...pr,
        docs: pr.docs.map((d) =>
          d.id === docId ? { ...d, partyModes: { ...d.partyModes, ...Object.fromEntries([...ids].map((id) => [id, 'redact' as const])) } } : d,
        ),
      }
    : {
        ...pr,
        entities: pr.entities.map((e) => (ids.has(e.id) ? { ...e, mode: 'redact' as const, managed: true } : e)),
        docs: pr.docs.map((d) => ({
          ...d,
          partyModes: Object.fromEntries(Object.entries(d.partyModes ?? {}).filter(([id]) => !ids.has(id))),
        })),
      };
  return {
    project,
    changed: open.filter((h) => !h.explicit).length,
    locked: open.filter((h) => h.explicit).length,
    never: targets.filter((h) => skip.has(h.entity.id)).length,
    counts: Object.fromEntries(cats.map((c) => [c, targets.filter((h) => h.category === c).length])) as Partial<Record<Category, number>>,
  };
}
export const tallies = (hits: Hit[]) => {
  const eff = effective(hits),
    count = (m: Mode) => [...eff.values()].filter((v) => v.mode === m).length;
  return { redact: count('redact'), alias: count('alias'), keep: count('keep') };
};
/** Auch bei älteren Mappen darf die Datumsoption nie Text einer gezeichneten Fläche freigeben. */
export const visibleInAi = (h: Hit, keepDates = false) =>
  !h.sources.includes('area') && (h.mode === 'keep' || (keepDates && h.category === 'date'));

/** A2/Paket 4: Treffer, die im KI-Text erscheinen, je Seite (gemeinsame Regel für Text und Herausgabe). */
function aiPlan(doc: Doc, hits: Hit[], keepDates: boolean) {
  return doc.pages.map((pg, i) => {
    const text = pg.lines.join('\n');
    const ai = hits
      .filter((h) => h.page === i)
      .map((h) =>
        visibleInAi(h, keepDates) ? { ...h, mode: 'keep' as const } : { ...h, mode: 'alias' as const },
      );
    const merged: Hit[] = ai.filter((h) => h.mode === 'keep');
    for (const group of overlapGroups(ai)) {
      if (new Set(group.map((h) => h.entity.id)).size === 1) {
        merged.push(...group);
        continue;
      }
      const start = group[0]!.start,
        end = Math.max(...group.map((h) => h.end)),
        longest = group.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
      merged.push({ ...longest, start, end, text: text.slice(start, end) });
    }
    return merged;
  });
}
/**
 * A2/Paket 4: Text für eine externe KI. Alle nicht sichtbaren Stellen werden zu Platzhaltern; bei Überlappung
 * verschiedener Parteien gilt der längste überdeckende Treffer. Der Text enthält nie Schwärzungsbalken.
 */
export function aiText(doc: Doc, hits: Hit[], keepDates = false) {
  const plan = aiPlan(doc, hits, keepDates);
  return doc.pages.map((pg, i) => expectedLines(pg, plan[i]!, true).join('\n')).join('\n\n');
}
/**
 * H1: Herausgabe festhalten. Je Platzhalter werden die Stellen gemerkt, die er ersetzt hat – sobald ein Text mit
 * Platzhaltern angezeigt oder ausgegeben wird (KI-Text, Ergebnisansicht, Dateivorschau, Export). So zählt jeder Weg,
 * auf dem er das Gerät verlassen kann (Kopieren, Ziehen, Datei). Liefert dieselbe Mappe, wenn nichts Neues dazukommt.
 */
export function emit(p: Project, doc: Doc, hits: Hit[], kind: 'ai' | 'file' = 'ai'): Project {
  let shown: Hit[];
  if (kind === 'ai') shown = aiPlan(doc, hits, !!p.aiDates).flat();
  else {
    const out = fileHits(doc, hits, p),
      eff = effective(out);
    shown = out.filter((h) => eff.get(h.key)?.mode === 'alias');
  }
  const out = { ...p.emitted };
  let added = false;
  for (const h of shown) {
    if (h.mode !== 'alias') continue;
    const spot = doc.id + '#' + h.key,
      list = out[h.entity.alias] ?? [];
    if (list.includes(spot)) continue;
    out[h.entity.alias] = [...list, spot];
    added = true;
  }
  return added ? { ...p, emitted: out, unsaved: true } : p;
}
/** Text der endgültigen Datei, wie ihn der Empfänger lesen kann (mit den Treffern aus fileHits). */
export function fileText(doc: Doc, hits: Hit[]) {
  return doc.pages
    .map((pg, i) =>
      expectedLines(
        pg,
        hits.filter((h) => h.page === i),
        true,
      ).join('\n'),
    )
    .join('\n\n');
}
/** Paket 7: Kennung der Dateiausgabe; ändert sie sich, gilt ein früherer Export nicht mehr. */
export function outputSig(doc: Doc, hits: Hit[]) {
  // ponytail: 53-Bit-Prüfsumme (cyrb53) genügt als Änderungskennung; keine kryptografische Aussage.
  const str = fileText(doc, hits) + '\u0000' + JSON.stringify(doc.areas ?? []);
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export interface Residual {
  name: string;
  count: number;
  owners: string[];
}
/** A6: bekannte Werte, die in der Ausgabe noch im Klartext stehen. Kein Vollständigkeitsnachweis. */
export function residuals(output: string, hits: Hit[], p: Project) {
  const leak = new Map<number, { text: string; owners: Set<string> }>(),
    keep = new Map<number, { text: string; owners: Set<string> }>();
  for (const id of new Set(hits.map((h) => h.entity.id))) {
    const e = p.entities.find((x) => x.id === id);
    if (!e) continue;
    const own = hits.filter((h) => h.entity.id === id),
      target = own.some((h) => h.mode !== 'keep') && !own.some((h) => h.mode === 'keep') ? leak : keep;
    const names = [...e.names];
    if (e.category === 'person') {
      const last = e.names[0]!.trim().split(/\s+/).at(-1)!;
      if (last.length >= 4 && !names.some((n) => normalize(n) === normalize(last))) names.push(last);
    }
    for (const n of names)
      for (const s of findTerm(output, n)) {
        const spot = target.get(s.start) ?? { text: s.text, owners: new Set<string>() };
        if (s.text.length >= spot.text.length) spot.text = s.text;
        spot.owners.add(e.names[0]!);
        target.set(s.start, spot);
      }
  }
  const group = (m: typeof leak) => {
    const out = new Map<string, Residual>();
    for (const { text, owners } of m.values()) {
      const r = out.get(text) ?? { name: text, count: 0, owners: [] };
      r.count++;
      r.owners = [...new Set([...r.owners, ...owners])];
      out.set(text, r);
    }
    return [...out.values()];
  };
  return { leaks: group(leak), kept: group(keep) };
}
export type SegmentKind = 'plain' | 'ok' | 'changed' | 'unknown' | 'ambiguous';
export interface Segment {
  text: string;
  kind: SegmentKind;
  name?: string;
  options?: { label: string; name: string; where?: string }[];
}
const squash = (s: string) => normalize(s).replace(/[^\p{L}\p{N}]/gu, '');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Häufigste Schreibweise je Partei und Sprache in den Dokumenten der Mappe und heutige Partei jeder Stelle. */
function spellings(p: Project, office: Term[]) {
  const counts = new Map<string, Map<string, number>>(),
    holder = new Map<string, string>();
  for (const d of p.docs) {
    let hits: Hit[];
    try {
      hits = hitsFor(d, p, office);
    } catch {
      continue;
    }
    for (const h of hits) {
      holder.set(d.id + '#' + h.key, h.entity.id);
      const k = h.entity.id + '/' + langOf(d.language),
        m = counts.get(k) ?? new Map<string, number>(),
        text = h.text.replace(/\s+/g, ' ');
      m.set(text, (m.get(text) ?? 0) + 1);
      counts.set(k, m);
    }
  }
  return {
    holder,
    spell: (e: Entity, lang: Lang) => {
      const m = counts.get(e.id + '/' + lang);
      return m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0]![0] : e.names[0]!;
    },
  };
}
/**
 * A1/Paket 1: Platzhalter einer KI-Antwort lokal zurückführen. Grundlage ist ausschließlich das Register der Mappe.
 * „erhalten“ gilt nur, wenn alle Stellen, die der Platzhalter im herausgegebenen Text ersetzt hat, heute derselben
 * Partei gehören. Sonst entscheidet der Mensch; nicht registrierte Platzhalter sind „unbekannt“. Tragen andere offene
 * Mappen denselben herausgegebenen Platzhalter, ist die Antwort nicht eindeutig zuzuordnen.
 */
export function restoreMarkers(input: string, p: Project, office: Term[] = [], others: Project[] = []): Segment[] {
  const { spell, holder } = spellings(p, office),
    byId = new Map(p.entities.map((e) => [e.id, e]));
  const owners = (label: string) => {
    const ids = (p.emitted?.[label] ?? []).map((s) => holder.get(s));
    return { emitted: ids.length > 0, clean: ids.every(Boolean), ids: [...new Set(ids.filter((x): x is string => !!x))] };
  };
  const entries = p.register.flatMap((x) => {
    const o = owners(x.label),
      ids = o.clean && o.ids.length ? o.ids : [...new Set([...o.ids, x.entity])];
    return ids.flatMap((id) => {
      const e = byId.get(id);
      return e ? [{ label: x.label, lang: x.lang, e }] : [];
    });
  });
  type Entry = (typeof entries)[number];
  const option = (x: Entry) => ({ label: x.label, name: spell(x.e, x.lang) });
  const byParty = (list: Entry[]) => [...new Map(list.map((x) => [x.e.id, x])).values()];
  // Herausgegebene Platzhalter anderer offener Mappen, mit deren Parteien als Wahl (auch nicht registrierte).
  const elsewhere = (label: string) => others.filter((q) => q.emitted?.[label]?.length);
  const away = (label: string) =>
    elsewhere(label).flatMap((q) => {
      const ids = new Set(q.register.filter((x) => x.label === label).map((x) => x.entity));
      return q.entities.filter((e) => ids.has(e.id)).map((e) => ({ label: q.id + '/' + e.id, name: e.names[0]!, where: q.name }));
    });
  const decide = (text: string, list: Entry[]): Segment => {
    const unique = byParty(list);
    return unique.length === 1
      ? { text, kind: 'changed', name: option(unique[0]!).name, options: unique.map(option) }
      : unique.length > 1
        ? { text, kind: 'ambiguous', options: unique.map(option) }
        : { text, kind: 'unknown' };
  };
  // Platzhalter ohne Klammern im freien Text an Wortgrenzen finden (nie still ersetzen).
  const free = [...entries].sort((a, b) => b.label.length - a.label.length).filter((x) => x.label.length >= 3);
  const bare = free.length
    ? new RegExp(
        '(?<![\\p{L}\\p{N}])(' + free.map((x) => escape(x.label).replace(/\s+/g, '\\s+')).join('|') + ')(?![\\p{L}\\p{N}])',
        'giu',
      )
    : null;
  const plain = (text: string, out: Segment[]) => {
    if (!text) return;
    let last = 0;
    if (bare)
      for (const m of text.matchAll(bare)) {
        if (m.index! > last) out.push({ text: text.slice(last, m.index), kind: 'plain' });
        last = m.index! + m[0].length;
        out.push(decide(m[0], free.filter((x) => squash(x.label) === squash(m[0]))));
      }
    if (last < text.length) out.push({ text: text.slice(last), kind: 'plain' });
  };
  const segments: Segment[] = [];
  let last = 0;
  for (const m of input.matchAll(/\[([^[\]\n]{1,60})\]/gu)) {
    plain(input.slice(last, m.index), segments);
    last = m.index! + m[0].length;
    const inner = m[1]!.trim(),
      exact = entries.filter((x) => x.label === inner),
      foreign = away(inner),
      outside = elsewhere(inner).length > 0,
      o = owners(inner);
    if (exact.length && !outside && o.emitted && o.clean && o.ids.length === 1) {
      segments.push({ text: m[0], kind: 'ok', name: spell(byId.get(o.ids[0]!)!, exact[0]!.lang) });
      continue;
    }
    if (exact.length && !outside && !o.emitted) {
      // Registriert, aber nie herausgegeben: nur als Vorschlag.
      segments.push(decide(m[0], exact));
      continue;
    }
    if (exact.length || outside) {
      segments.push({ text: m[0], kind: 'ambiguous', options: [...byParty(exact).map(option), ...foreign] });
      continue;
    }
    const loose = entries.filter((x) => squash(x.label) === squash(inner));
    if (loose.length) {
      segments.push(decide(m[0], loose));
      continue;
    }
    // Verkürzte Marker wie „[B]“ oder „[01]“ und Anfänge wie „[Mandantin]“.
    const short = /^(\p{Lu}{1,2}|\d{1,3})$/u.test(inner)
      ? entries.filter((x) => x.label.endsWith(' ' + inner))
      : squash(inner).length >= 4
        ? entries.filter((x) => squash(x.label).startsWith(squash(inner)))
        : [];
    segments.push(decide(m[0], short));
  }
  plain(input.slice(last), segments);
  return segments;
}
/** Beispielantwort einer KI zum Ausprobieren der Rückführung, aus den tatsächlichen Platzhaltern gebildet. */
export function sampleAnswer(text: string, language: string) {
  const found = [...new Set([...text.matchAll(/\[([^[\]\n]{1,60})\]/gu)].map((m) => m[1]!))];
  const people = found.filter((l) => !/\d/.test(l));
  const a = people[0] ?? found[0] ?? 'Person A',
    b = people[1] ?? found[1] ?? a;
  if (language.toUpperCase() === 'IT')
    return (
      `Bozza di risposta:\n\nGentili colleghi,\nper conto di [${a}] confermiamo il ricevimento del pagamento. ` +
      `Chiediamo a [${b.toLowerCase()}] di integrare la documentazione entro due settimane.\n` +
      `Un richiamo da parte di [Persona Z] è previsto. La parte [B] si riserva ulteriori passi.`
    );
  return (
    `Entwurf einer Antwort:\n\nSehr geehrte Damen und Herren,\nnamens der [${a}] bestätigen wir den Zahlungseingang. ` +
    `Wir bitten [${b.toLowerCase()}], die Unterlagen binnen zwei Wochen zu ergänzen.\n` +
    `Ein Rückruf durch [Person Z] ist vorgesehen. Die Partei [B] behält sich weitere Schritte vor.`
  );
}
/** Zuordnungsvorschläge, die dieses Dokument betreffen (B1). */
export function openTips(doc: Doc, hits: Hit[], p: Project, office: Term[]) {
  const ids = new Set(hits.map((h) => h.entity.id));
  const open = (surname: string) =>
    doc.pages.some((pg, i) =>
      findTerm(pg.lines.join('\n'), surname).some((s) => !hits.some((h) => h.page === i && h.start <= s.start && h.end >= s.end)),
    );
  return suggestions(p, office).filter((s) => (s.kind === 'merge' ? ids.has(s.a.id) || ids.has(s.b.id) : open(s.surname)));
}

/** Regeln für Organisationen für Trentino/Veneto.
 *  1. „Comune di / Gemeinde + Gemeindename“ ist eine Organisation (ISTAT-Liste, CC BY 4.0).
 *  2. Eine Spanne, die mit einer Rechtsform endet, ist nie eine Person.
 *  3. Organisationsspannen werden über typische Zusätze hinter der Rechtsform verlängert, nie über Zeilen oder Sätze hinaus.
 *  Herkunft der Liste municipalities.json siehe licenses/istat/NOTICE.de.md. */
import municipalities from './municipalities.json';
import type { Finding } from './types';

// Gemeindenamen exakt (Großschreibung wie amtlich) oder ganz in Versalien; Wortanzahl begrenzt die Suche.
const NAMES = new Set<string>();
let maxWords = 1;
for (const name of municipalities.names) {
  NAMES.add(name);
  NAMES.add(name.toLocaleUpperCase('it'));
  maxWords = Math.max(maxWords, name.split(' ').length);
}
const PREFIX =
  /(?<![\p{L}\p{N}])(?:Comune[ \t]+di[ \t]+|Comune[ \t]+d['’][ \t]*|Comun[ \t]+de[ \t]+|Marktgemeinde[ \t]+|Stadtgemeinde[ \t]+|Gemeinde[ \t]+)/giu;
const WORD = /[\p{L}\p{N}'’.\-]+/uy;

function municipalityAt(text: string, from: number): number {
  // Längster Gemeindename ab „from“, nur über Leerzeichen/Tabs in derselben Zeile.
  const ends: number[] = [];
  let pos = from;
  for (let i = 0; i < maxWords; i++) {
    WORD.lastIndex = pos;
    const m = WORD.exec(text);
    if (!m) break;
    // Satzpunkt am Wortende gehört nicht zum Namen („Isera.“), wohl aber in Namen wie „S. Martino“.
    let end = pos + m[0].length;
    while (end > pos && /[.'’\-]/u.test(text[end - 1]!)) end--;
    ends.push(end);
    const gap = /^[ \t]+/u.exec(text.slice(end, end + 8));
    if (!gap || end !== pos + m[0].length) break;
    pos = end + gap[0].length;
  }
  for (const end of ends.reverse()) if (NAMES.has(text.slice(from, end))) return end;
  return -1;
}

// Rechtsformen: mit Punkten in beliebiger Schreibung, ohne Punkte nur in Versalien; deutsche Kurzformen nur in Versalien.
const LEGAL_END = new RegExp(
  String.raw`(?<![\p{L}(])(?:` +
    String.raw`S\.[ ]?[RrPpNnAa]\.[ ]?[LlAaCcSs]\.?(?:[ ]?[Ss]\.?)?|S\.[ ]?[Aa]\.[ ]?[Pp]\.[ ]?[Aa]\.?|S\.[ ]?[Cc]\.[ ]?[Aa]\.[ ]?[Rr]\.[ ]?[Ll]\.?|` +
    String.raw`SRLS?|SPA|SNC|SAS|SAPA|SCARL|STP|S\.[ ]?T\.[ ]?P\.?|` +
    String.raw`[Ss]oc\.[ ]?[Cc]oop\.?|GmbH|GMBH|G\.M\.B\.H\.|KG|OHG|OG|AG` +
    String.raw`)$`,
  'u',
);
const ENDS_PARTNERSHIP = /(?:S\.[ ]?[AaNn]\.[ ]?[SsCc]\.?|SAS|SNC)$/u;
const ENDS_LEGAL_NO_DOT = /(?:S\.R\.L|S\.P\.A|S\.N\.C|S\.A\.S|S\.r\.l|S\.p\.A|S\.n\.c|S\.a\.s)$/u;
// Gesellschafternamen: ohne Punkte im Wort (Initialen „L.“ erlaubt), höchstens vier Wörter, nur in derselben Zeile.
const UPPER = String.raw`(?:\p{Lu}\.|\p{Lu}[\p{Lu}'’\-]+)(?:[ \t]+(?:\p{Lu}\.|\p{Lu}[\p{Lu}'’\-]+)){0,3}`;
const TITLE = String.raw`(?:\p{Lu}\.|\p{Lu}[\p{Ll}'’\-]+)(?:[ \t]+(?:\p{Lu}\.|\p{Lu}[\p{Ll}'’\-]+)){0,3}`;
const partners = (name: string, di: string, and: string) =>
  new RegExp(String.raw`[ \t]+${di}[ \t]+(${name}(?:[ \t]+(?:${and}|&)[ \t]+${name}){0,3})(?:[ \t]*&[ \t]*C\.?)?`, 'uy');
const PARTNERS_UPPER = partners(UPPER, '(?:DI|DEI)', '(?:E|ED)');
const PARTNERS_TITLE = partners(TITLE, '(?:di|dei)', '(?:e|ed)');
const TAILS: RegExp[] = [
  /[ \t]+(?:IN[ \t]+LIQUIDAZIONE|IN[ \t]+LIQUIDATION|SEMPLIFICATA|UNIPERSONALE|in[ \t]+liquidazione|semplificata|unipersonale)(?![\p{L}])/uy,
  /[ \t]+(?:IN[ \t]+SIGLA|CON[ \t]+SIGLA|IN[ \t]+FORMA[ \t]+ABBREVIATA|in[ \t]+sigla|con[ \t]+sigla|in[ \t]+forma[ \t]+abbreviata)[ \t]*:?[ \t]*(?:"[^"\n]{1,60}"|“[^”\n]{1,60}”|«[^»\n]{1,60}»)/uy,
  /[ \t]+(?:SOCIETA['’]?|SOCIETÀ|[Ss]ociet[àa]['’]?)[ \t]+(?:TRA|tra)[ \t]+(?:PROFESSIONISTI|professionisti)/uy,
  /[ \t]+(?:S\.[ ]?T\.[ ]?P\.?|STP)(?![\p{L}])/uy,
];
const isUpper = (s: string) => {
  const letters = [...s].filter((c) => /\p{L}/u.test(c));
  return letters.length > 0 && letters.filter((c) => /\p{Lu}/u.test(c)).length / letters.length > 0.8;
};

function extend(text: string, f: Finding): Finding {
  let end = f.end;
  for (let round = 0; round < 4; round++) {
    let grown = false;
    if (ENDS_LEGAL_NO_DOT.test(text.slice(f.start, end)) && text[end] === '.') {
      end += 1;
      grown = true;
    }
    const span = text.slice(f.start, end);
    const tails = ENDS_PARTNERSHIP.test(span) ? [isUpper(span) ? PARTNERS_UPPER : PARTNERS_TITLE, ...TAILS] : TAILS;
    for (const tail of tails) {
      tail.lastIndex = end;
      const m = tail.exec(text);
      // „S.a.s. di Trento“: ein Ort ist kein Gesellschafter.
      if (!m || !m[0].length || (m[1] && NAMES.has(m[1]))) continue;
      end += m[0].length;
      grown = true;
      break;
    }
    if (!grown) break;
  }
  return end === f.end ? f : { ...f, end, text: text.slice(f.start, end) };
}

const userOwned = (f: Finding) => f.sources.some((s) => s === 'manual' || s === 'area' || s === 'library');

/** Wendet Regel 2 und 3 auf erkannte Stellen an und liefert die Stellen aus Regel 1 zusätzlich. */
export function organizationRules(text: string, found: Finding[]): Finding[] {
  // Stellen, die der Nutzer festgelegt hat (Bibliothek, eigene Markierung), werden weder umgestuft noch überdeckt.
  const fixed = found.filter(userOwned);
  const adjusted = found.map((f) => {
    if (userOwned(f) || fixed.some((p) => p.start <= f.start && p.end >= f.end)) return f;
    const category = f.category === 'person' && LEGAL_END.test(f.text.trimEnd()) ? 'org' : f.category;
    const g = category === f.category ? f : { ...f, category };
    return g.category === 'org' ? extend(text, g) : g;
  });
  for (const m of text.matchAll(PREFIX)) {
    const end = municipalityAt(text, m.index! + m[0].length);
    if (end > 0) adjusted.push({ start: m.index!, end, text: text.slice(m.index!, end), category: 'org', sources: ['rule'] });
  }
  return adjusted;
}

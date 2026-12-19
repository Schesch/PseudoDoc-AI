/** Deterministic recognizers: structured identifiers found by regex, with a
 *  checksum-driven confidence where one exists. Run BEFORE the NER model.
 *
 *  Design choice: detect by structure, not by checksum. A malformed IBAN or
 *  Codice Fiscale (OCR/typo) is still surfaced for review — the checksum only
 *  raises/lowers confidence. Over-detection is acceptable (review-first);
 *  silent under-detection is not. */
import {
  codiceFiscaleIsValid,
  ibanIsValid,
  luhnIsValid,
  partitaIvaIsValid,
} from "./checksums";
import { canonicalDate } from "./date-value";
import type { EntityType, Span } from "./types";

function scan(
  text: string,
  re: RegExp,
  type: EntityType,
  score: (match: string) => { confidence: number; checksumValid?: boolean } | null,
): Span[] {
  const out: Span[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const value = m[0];
    const s = score(value);
    if (s) {
      out.push({
        start: m.index,
        end: m.index + value.length,
        text: value,
        type,
        source: "validator",
        confidence: s.confidence,
        ...(s.checksumValid === undefined ? {} : { checksumValid: s.checksumValid }),
      });
    }
    if (m.index === re.lastIndex) re.lastIndex++;
  }
  return out;
}

/** Die letzte Gruppe ist der Wert. Der Kontext bleibt im Dokument lesbar. */
function namedValues(text: string, pattern: RegExp, type: EntityType, confidence: number): Span[] {
  return Array.from(text.matchAll(pattern), match => {
    const value = match[match.length - 1]!, end = match.index! + match[0].length;
    return { start: end - value.length, end, text: value, type, source: "validator", confidence };
  });
}

const EMAIL = /\b[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9.]|-(?:\r?\n[ \t]*)?)+\.[A-Za-z]{2,}\b/g;
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Za-z0-9]){10,30}\b/g;
const CODICE_FISCALE = /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/g;
const PARTITA_IVA = /\b(?:IT[ \t\u00a0]?)?\d{11}\b/g;
const IP = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
// Court/case references: Italian "R.G. n. 1234/2025", German "Az. 12 C 345/25".
const CASE_ID_IT = /\bR\.\s?G\.\s?n\.\s?\d+\s?\/\s?\d{2,4}\b/g;
const CASE_ID_DE = /\bAz\.\s?\d+\s?[A-Za-z]{0,3}\s?\d*\s?\/\s?\d{2,4}\b/g;
// Protocol/document numbers: "PROT-2025-000917".
const DOCUMENT_ID = /\b[A-Z]{2,6}-\d{4}-\d{3,8}\b/g;
const URL = /\bhttps?:\/\/[^\s<>"']+/g;
// Ohne Schema nur www oder bekannte Endungen; nie innerhalb einer Mailadresse beginnen.
const DOMAIN_LABEL = String.raw`[\p{L}\d](?:[\p{L}\d-]{0,61}[\p{L}\d])?`;
const WEB_DOMAIN = new RegExp(String.raw`(?<![\p{L}\d_.@-])(?:www\.(?:${DOMAIN_LABEL}\.)+[\p{L}]{2,63}|(?:${DOMAIN_LABEL}\.)+(?:example|com|org|net|info|biz|edu|gov|eu|de|it|at|ch|uk|fr|es|nl|io|dev|online))(?![\p{L}\d_@-]|\.[\p{L}\d])(?:[/?#][^\s<>"'«»]*)?`, "giu");
const REFERENCE_VALUE = String.raw`((?=[A-Z\d/-]{0,63}\d)[A-Z\d]+(?:[-/][A-Z\d]+)+|\d{3,16})(?![\p{L}\d_/-])`;
const CASE_LABEL = String.raw`(?:Ihr(?:e[sr]?)?\s+Zeichen|Unser(?:e[sr]?)?\s+Zeichen|Aktenzeichen|Geschäftszahl|Aktennummer|(?:Teil)?vorgang|(?:sotto)?fascicolo|pratica|(?:[NV]s\.\s*)?rif\.?|(?:our|your)\s+ref(?:erence|\.)?)`;
const INVOICE_LABEL = String.raw`(?:Rechnung|Honorarnote)\s+(?:Nr\.?|Nummer)|Fattura(?:\s+n(?:r?\.|umero))?|Invoice(?:\s+(?:No\.?|number))?`;
const FIELD_SEPARATOR = String.raw`(?:\s*[:#]\s*|\s+|(?<=\.))`;
const CASE_VALUE = new RegExp(String.raw`\b${CASE_LABEL}${FIELD_SEPARATOR}${REFERENCE_VALUE}`, "giu");
const INVOICE_VALUE = new RegExp(String.raw`\b(?:${INVOICE_LABEL})${FIELD_SEPARATOR}${REFERENCE_VALUE}(?![.,]\d)`, "giu");
const TAX_VALUE = /\b(?:Steueridentifikationsnummer|Steuer[- ]?ID|Tax identification number|Tax ID|SSN)(?:\s+(?:lautet|ist|is))?\s*[:#]?\s*(\d{11}|\d{3}-\d{2}-\d{4})\b/gi;
const BIC_VALUE = /\b(?:BIC|SWIFT(?:[ /-]BIC)?)\b\s*:?\s*([A-Z]{6}[A-Z\d]{2}(?:[A-Z\d]{3})?)\b/g;

// Phone: optional +CC then grouped digits. Filtered by digit count to cut noise.
const PHONE = /(?:\+\d{1,3}[\s.\-/]?)?(?:\(?\d{2,4}\)?[\s.\-/]?){2,6}\d{2,4}/g;

export function emailSpans(t: string): Span[] {
  return scan(t, EMAIL, "EMAIL", () => ({ confidence: 0.95 }));
}

export function ibanSpans(t: string): Span[] {
  return scan(t, IBAN, "BANK-ACCOUNT", (v) => {
    const valid = ibanIsValid(v);
    return { confidence: valid ? 0.99 : 0.7, checksumValid: valid };
  });
}

export function codiceFiscaleSpans(t: string): Span[] {
  return [...namedValues(t, TAX_VALUE, "TAX-ID", 1), ...scan(t, CODICE_FISCALE, "TAX-ID", (v) => {
    const valid = codiceFiscaleIsValid(v);
    return { confidence: valid ? 0.99 : 0.7, checksumValid: valid };
  })];
}

export function partitaIvaSpans(t: string): Span[] {
  return scan(t, PARTITA_IVA, "VAT-ID", (v) => {
    const valid = partitaIvaIsValid(v);
    return { confidence: valid ? 0.99 : 0.6, checksumValid: valid };
  });
}

export function bankCodeSpans(t: string): Span[] {
  return namedValues(t, BIC_VALUE, "BANK-ACCOUNT", 0.95);
}

export function cardSpans(t: string): Span[] {
  // Only surface card-like runs that pass Luhn — otherwise far too noisy.
  const CARD = /\b(?:\d[ -]?){12,19}\b/g;
  return scan(t, CARD, "BANK-ACCOUNT", (v) =>
    luhnIsValid(v) ? { confidence: 0.9, checksumValid: true } : null,
  );
}

export function ipSpans(t: string): Span[] {
  return scan(t, IP, "IP", (v) =>
    v.split(".").every((o) => Number(o) <= 255) ? { confidence: 0.8 } : null,
  );
}

export function urlSpans(t: string): Span[] {
  const matches = [...scan(t, URL, "URL", () => ({ confidence: 0.85 })),
    ...scan(t, WEB_DOMAIN, "URL", () => ({ confidence: 0.85 }))];
  return matches.map(span => {
    const text = span.text.replace(/[.,;:!?\]\)]+$/u, "");
    return { ...span, text, end: span.start + text.length };
  });
}

export function caseIdSpans(t: string): Span[] {
  return [
    ...namedValues(t, CASE_VALUE, "CASE-ID", 0.97),
    ...scan(t, CASE_ID_IT, "CASE-ID", () => ({ confidence: 0.9 })),
    ...scan(t, CASE_ID_DE, "CASE-ID", () => ({ confidence: 0.85 })),
  ];
}

export function documentIdSpans(t: string): Span[] {
  return [...namedValues(t, INVOICE_VALUE, "DOCUMENT-ID", 0.97),
    ...scan(t, DOCUMENT_ID, "DOCUMENT-ID", () => ({ confidence: 0.8 }))];
}

export function phoneSpans(t: string): Span[] {
  return scan(t, PHONE, "PHONE", (v) => {
    const digits = v.replace(/\D/g, "").length;
    const hasPlus = v.includes("+");
    if (digits < 8 || digits > 15) return null;
    if (!hasPlus && digits < 9) return null;
    return { confidence: hasPlus ? 0.6 : 0.5 };
  });
}

// --- Phase 12 additions -----------------------------------------------------

/** Month names DE (incl. Austrian Jänner), IT, EN — for textual dates. */
const MONTHS =
  "Januar|Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|" +
  "gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|" +
  "January|February|March|April|May|June|July|August|September|October|November|December";
// Numerisch mit Jahr sowie ausgeschriebene Daten in DE, IT und EN.
const DATE_NUMERIC = /\b(?:\d{1,2}([./-])\d{1,2}\1(?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2})\b/g;
const DATE_TEXTUAL = new RegExp(
  String.raw`\b(?:\d{1,2}\.?\s*(?:${MONTHS})\s*\d{4}|(?:${MONTHS})\s*\d{1,2},?\s*\d{4})\b`, "gi",
);
const MONTH_YEAR = new RegExp(String.raw`\b(?:${MONTHS})\s+[12]\d{3}\b`, "gi");
const NUMERIC_RANGE = /\b(\d{1,2})([./])(\d{1,2})\.?[ \t]*[–—-][ \t]*(\d{1,2})\2(\d{1,2})\2(\d{4})\b/g;
const SHORT_MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const monthName = `(?:${MONTHS}|${SHORT_MONTHS.join("|")})`;
const TEXT_RANGE = new RegExp(String.raw`\b(\d{1,2})\.?\s+(${monthName})\.?[ \t]*[–—-][ \t]*(\d{1,2})\.?\s+(${monthName})\.?\s+(\d{4})\b`, "gi");
const CLOCK = /\b(?:um|(?:alle\s+)?ore|at)\s+((?:[01]?\d|2[0-3]):[0-5]\d)\b/gi;
const VERSION_PREFIX = /\b(?:v(?:er(?:sion(?:e)?)?\.?)?|release|build)\s*[:#]?\s*$/i;

function rangeDates(t: string): Span[] {
  const dates: Span[] = [];
  const calendar = (d: string, m: string, y: string) => {
    const short = SHORT_MONTHS.findIndex(n => n.toLowerCase() === m.toLowerCase());
    return canonicalDate(/^\d+$/.test(m) ? `${d}.${m}.${y}` :
      short >= 0 ? `${d}.${short + 1}.${y}` : `${d} ${m} ${y}`);
  };
  for (const pattern of [NUMERIC_RANGE, TEXT_RANGE]) for (const m of t.matchAll(pattern)) {
    const [d1, m1, d2, m2, year] = pattern === NUMERIC_RANGE
      ? [m[1]!, m[3]!, m[4]!, m[5]!, m[6]!] : m.slice(1) as [string,string,string,string,string];
    if (calendar(d1, m1, year) && calendar(d2, m2, year)) {
      dates.push({ start: m.index!, end: m.index! + m[0].length, text: m[0], type: "DATE", source: "validator", confidence: 0.95 });
    }
  }
  return dates;
}

export function dateSpans(t: string): Span[] {
  const numeric = scan(t, DATE_NUMERIC, "DATE", (v) => {
    const iso = /^\d{4}-/.test(v), parts = v.split(/[./-]/).map(Number);
    const [day,month] = iso ? [parts[2]!,parts[1]!] : [parts[0]!,parts[1]!];
    // Auch amerikanische numerische Daten sind zulässig, wenn nur diese Reihenfolge plausibel ist.
    return (day >= 1 && day <= 31 && month >= 1 && month <= 12) ||
      (!iso && /[/-]/.test(v) && day >= 1 && day <= 12 && month >= 1 && month <= 31)
      ? { confidence: 0.85 } : null;
  }).filter(s => !VERSION_PREFIX.test(t.slice(Math.max(0, s.start - 20), s.start)) &&
    !/(?:\d\.|[\p{L}\d_])$/u.test(t.slice(Math.max(0, s.start - 2), s.start)) && !/^\.\d/.test(t.slice(s.end,s.end+2)));
  return [...numeric, ...rangeDates(t), ...scan(t, DATE_TEXTUAL, "DATE", () => ({ confidence: 0.9 })),
    ...scan(t, MONTH_YEAR, "DATE", () => ({ confidence: 0.85 })), ...namedValues(t, CLOCK, "DATE", 0.9)];
}

const PROJECT_WORD = String.raw`[\p{Lu}][\p{L}\p{M}\d]*(?:[-’'][\p{L}\p{M}\d]+)*`;
const PROJECT_PREFIX = "(?:Projekt|Wohnanlage|Bauvorhaben|[Pp]rogetto|[Cc]omplesso residenziale|[Pp]roject)";
const PROJECT_QUOTED = new RegExp(String.raw`\b${PROJECT_PREFIX}[ \t]+[„“«"‘](${PROJECT_WORD}(?:[ \t]+[\p{L}\p{M}\d’'-]+){0,7})(?=[“”»"’])`, "gu");
const PROJECT_NAMED = new RegExp(String.raw`\b(${PROJECT_PREFIX}[ \t]+${PROJECT_WORD}(?:[ \t]+${PROJECT_WORD}){0,3}|(?:${PROJECT_WORD}[ \t]+){1,3}Project)(?![\p{L}\p{M}\d_’'-])`, "gu");
const GENERAL_PROJECT_WORDS = /^(?:das|dieses|ein|unser|the|a|this|our|new|il|un|questo|nostro|project|projekt|progetto|vorhaben|management|plan|team|manager|report|update|leitung|stand|antrag|wurde|wird|ist)$/iu;
export function projectSpans(t: string): Span[] {
  const plain = namedValues(t, PROJECT_NAMED, "PROJECT", 0.93).flatMap(span => {
    const suffix = span.text.endsWith(" Project");
    const text = suffix ? span.text.replace(/^(?:The|This|Our|A)[ \t]+/u,"") : span.text;
    const name = suffix ? text.slice(0,-8) : text.replace(new RegExp(`^${PROJECT_PREFIX}[ \\t]+`),"");
    if (name.length < 2 || name.split(/\s+/u).some(w => GENERAL_PROJECT_WORDS.test(w))) return [];
    return [{ ...span, start: span.end-text.length, text }];
  });
  return [...namedValues(t, PROJECT_QUOTED, "PROJECT", 0.96), ...plain];
}

// Südtirol land register / cadastre: parcel refs P.ed. / P.f. / Bp. / Gp. and
// the Einlagezahl (EZ). "P.ed. 123", "P.f. 456/2", "EZ 789".
const PROPERTY =
  /\b(?:P\.?\s?ed\.?|P\.?\s?f\.?|Bp\.?|Gp\.?|E\.?\s?Z\.?|Einlagezahl)\s?\d+(?:\/\d+)?\b/gi;

export function propertySpans(t: string): Span[] {
  return scan(t, PROPERTY, "PROPERTY-ID", () => ({ confidence: 0.8 }));
}

// Vehicle plates. Italian/South-Tyrolean AA123BB (also spaced); German/Austrian
// dashed form BZ-AB123. The dash requirement on the German form cuts noise.
const PLATE_IT = /\b[A-Z]{2}\s?\d{3}\s?[A-Z]{2}\b/g;
const PLATE_DE = /\b[A-Z]{1,3}-[A-Z]{1,2}\s?\d{1,4}\b/g;

export function vehicleSpans(t: string): Span[] {
  return [
    ...scan(t, PLATE_IT, "VEHICLE-ID", () => ({ confidence: 0.75 })),
    ...scan(t, PLATE_DE, "VEHICLE-ID", () => ({ confidence: 0.7 })),
  ];
}

// Italian Tessera Sanitaria (health card) number: 20 digits. A 20-digit run is
// vanishingly rare in prose, so matching it directly is safe enough.
const TESSERA = /\b\d{20}\b/g;

export function tesseraSanitariaSpans(t: string): Span[] {
  return scan(t, TESSERA, "DOCUMENT-ID", () => ({ confidence: 0.8 }));
}

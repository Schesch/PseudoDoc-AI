import type { Finding } from '../pro/src/types';

// Windows-Regel v2. Nur ein expliziter Listentitel mit mindestens drei direkt
// folgenden Namenszeilen und mindestens einer exakten Modellbestätigung.
const heading = /^(?:Teilnahmeliste|Teilnehmerliste|Anwesenheitsliste|Elenco (?:dei )?partecipanti|Lista (?:dei )?partecipanti|Attendance list|Participant list|List of participants)(?:\s+(?:der|des|für|del|della|per|for|of)\s+.{1,90})?\s*:?$/iu;
const token = /^(?:\p{Lu}[’'])?\p{Lu}[\p{Ll}\p{M}]{1,39}(?:[-’']\p{Lu}[\p{Ll}\p{M}]{1,39})?$/u;
const excluded = /^(?:Gmbh|Srl|Ltd|Inc|Corp|Group|Holding|Hotel|Firma|Company|Studio|Projekt|Progetto|Project|Seite|Pagina|Page)$/iu;

export function rosterFindings(lines: string[], model: Finding[]): Finding[] {
  if (!lines.some(line => heading.test(line.trim()))) return model;
  const confirmed = new Map(model.filter(hit => hit.category === 'person').map(hit => [hit.start, hit.end]));
  const people = new Map<number, Finding>();
  let offset = 0;
  let candidates: Finding[] | undefined;
  function flush() {
    if (candidates && candidates.length >= 3 && candidates.some(hit => confirmed.get(hit.start) === hit.end))
      for (const person of candidates) people.set(person.start, person);
    candidates = undefined;
  }
  for (const line of lines) {
    const text = line.trim();
    if (heading.test(text)) {
      flush();
      candidates = [];
    } else if (candidates) {
      const words = text.split(/[ \t]+/);
      if (words.length === 2 && words.every(w => token.test(w) && !excluded.test(w))) {
        const start = offset + line.indexOf(text);
        candidates.push({ start, end: start + text.length, text, category: 'person', sources: ['rule'] });
      } else flush();
    }
    offset += line.length + 1;
  }
  flush();
  if (!people.size) return model;
  // Nur vollständig abgedeckte, zeilenübergreifende Personentreffer aufteilen.
  // Sonst verdrängt ein gemeinsamer Modelltreffer die beiden Einzelpersonen.
  const combined = model.filter(hit => {
    if (hit.category !== 'person' || !hit.text.includes('\n')) return true;
    let start = hit.start;
    for (const line of hit.text.split('\n')) {
      if (people.get(start)?.text !== line) return true;
      start += line.length + 1;
    }
    return start - 1 !== hit.end;
  });
  return [...combined, ...people.values()];
}

// Erst nach den Organisationsregeln entscheiden. Auch ein aus einem anderen
// Dokument übernommener Listenhinweis darf keinen andersartigen Treffer verdrängen.
export function resolveRosterConflicts(found: Finding[]): Finding[] {
  const others = found.filter(h => h.category !== 'person');
  return found.filter(h => h.category !== 'person' || !h.sources.includes('rule') ||
    !others.some(other => other.start < h.end && other.end > h.start));
}

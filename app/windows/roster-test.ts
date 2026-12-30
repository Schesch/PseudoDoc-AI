/** Synthetische Strukturtests v2. Die vorgegebene Modellantwort isoliert die Regel. */
import assert from 'node:assert/strict';
import { rosterFindings } from './roster';
import type { Doc, Finding } from '../pro/src/types';

const name = (text: string, value: string): Finding => {
  const start = text.indexOf(value);
  assert.notEqual(start, -1);
  return { start, end: start + value.length, category: 'person', text: value, sources: ['gliner'] };
};
for (const [title, people] of [
  ['Teilnehmerliste', ['Zoë Nordhain', 'Mia Rosenau', 'Jana König-Thal']],
  ['Elenco dei partecipanti', ['Elisa D’Arco', 'Anna Vallero', 'Remo Pratolivo']],
  ['List of participants', ['Liz Broadmere', 'Max Rosemont', 'Paul Ashstone']],
  ['Anwesenheitsliste für Bozen', ['Ava Kronwald', 'Dario Verdemare', 'Tessa Hölztal']],
] as const) {
  const lines = ['📄', title, ...people, '', 'Timo Bergfeld'];
  const text = lines.join('\n');
  const first = name(text,people[0]);
  const both = name(text,people[1] + '\n' + people[2]);
  const hits = rosterFindings(lines,[first,both]);
  assert(!hits.includes(both));
  assert.deepEqual(hits.filter(h => h.sources.includes('rule')),people.map(value =>
    ({ ...name(text,value), sources:['rule'] })));
  assert.deepEqual(rosterFindings(lines,[]),[]);
  assert.deepEqual(rosterFindings(lines,[{...both, category:'org'}]),[{...both, category:'org'}]);
  const outside = name(text,people[2] + '\n\nTimo Bergfeld');
  assert(rosterFindings(lines,[first,outside]).includes(outside));
}
for (const lines of [
  ['Produktliste', 'Lea Birkenhain', 'Silber Blau', 'Bogen Rot'],
  ['Teilnahmeliste', 'Lea Birkenhain', 'Timo Sternwald'],
  ['Teilnahmeliste', 'Lea Birkenhain', 'Licht GmbH', 'Bogen AG'],
  ['Attendance list', 'Lea Birkenhain', 'Page 1', 'Ava Greyhill', 'Lawrence Daleview'],
  ['Elenco dei partecipanti', 'Lea Birkenhain', 'Le persone arrivano.', 'Studio Chiaro'],
]) {
  const first = name(lines.join('\n'),'Lea Birkenhain');
  assert.deepEqual(rosterFindings(lines,[first]),[first]);
}
assert.deepEqual(rosterFindings(['Teilnahmeliste','Große Teller','Kleine Tassen','Rote Stühle'],[]),[]);

process.env.PSEUDODOC_DESKTOP = '1';
process.env.PSEUDODOC_PLATFORM ??= 'windows';
const { desktopFindings, emptyProject, indexProject, hitsFor, pieces } = await import('../pro/src/recognition');
function document(id: string, lines: string[], model: Finding[]): Doc {
  return {
    id, name: id + '.docx', language: 'de', format: 'DOCX', attached: true, protectedExport: true,
    pages: [{ lines, scan: false }], choices: {}, manual: {}, only: ['org'], modelResults: { gliner: [model] },
  };
}
for (const [title, first, second, company] of [
  ['Teilnehmerliste', 'Lea Birkenhain', 'Mia Rosenau', 'Fichtenau Technik'],
  ['Elenco dei partecipanti', 'Elisa D’Arco', 'Anna Vallero', 'Vallechiara Tecnica'],
  ['List of participants', 'Liz Broadmere', 'Max Rosemont', 'Fieldstone Technology'],
  ['Anwesenheitsliste für Bozen', 'Ava Kronwald', 'Dario Verdemare', 'Pratolivo Tecnologia'],
] as const) {
  const lines = [title, first, second, company, 'Gemeinde Bozen'];
  const text = lines.join('\n');
  const person = name(text, first);
  const org = (t: string): Finding => ({ ...name(t, company), category: 'org' });
  const direct = document('direct', lines, [person, org(text)]);
  const list = document('list', lines, [person]);
  const other = document('other', [company, second], [org(company)]);
  const people = [first, second, 'Elia Nebelwald'];
  const names = document('names', [title, ...people], [person]);
  const base = { ...emptyProject('Test', '', 'south'), docs: [names] };
  const items = desktopFindings(names, base);
  assert.deepEqual(items.map(h => [h.page, h.start, h.end, h.category, h.text]), people.map(value => {
    const { start, end } = name(names.pages[0]!.lines.join('\n'), value);
    return [0, start, end, 'person', value];
  }), title);
  const unconfirmed = document('unconfirmed', [title, ...people], []);
  assert.deepEqual(desktopFindings(unconfirmed, { ...base, docs: [unconfirmed] }), []);
  for (const docs of [[direct], [list, other], [other, list]]) {
    const pool = { ...base, docs };
    const project = indexProject(pool, []);
    for (const doc of docs) {
      const hits = hitsFor(doc, project, []);
      const positions = ({ start, end, category, sources }: Finding) => [start, end, category, sources];
      assert.deepEqual(desktopFindings(doc, pool).map(positions), hits.map(positions));
      const output = pieces(doc.pages[0]!.lines.join('\n'), hits).filter(x => x.mode === 'plain').map(x => x.text).join('');
      assert.equal(output.includes(company), false, title + ' / ' + doc.id);
      assert.equal(output.includes('Gemeinde Bozen'), false);
      assert(hits.some(h => h.text === company && h.category === 'org' && h.mode === 'redact'));
      assert(hits.some(h => h.text === second && h.category === 'person' && h.mode === 'keep'));
      if (doc !== other) assert(hits.some(h => h.text === 'Gemeinde Bozen' && h.category === 'org'));
    }
  }
}
console.log(process.env.PSEUDODOC_PLATFORM, 'Listenregel v2, Einzelspannen, Gegenbeispiele und Organisationsschutz in DE/IT/EN/gemischt geprüft.');

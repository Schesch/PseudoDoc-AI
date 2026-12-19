/** Prüft app/pro/src/org-rules.ts mit erfundenen Firmen und Personen (Gemeindenamen sind amtliche Ortsnamen).
 *  Ausführen: pnpm exec tsx app/pro/tools/check-org-rules.ts */
import assert from 'node:assert/strict';
import { organizationRules } from '../src/org-rules';
import type { Finding } from '../src/types';

const at = (text: string, part: string, category: Finding['category'], source: Finding['sources'][number] = 'gliner'): Finding => {
  const start = text.indexOf(part);
  assert.ok(start >= 0, part);
  return { start, end: start + part.length, text: part, category, sources: [source] };
};
const spans = (fs: Finding[]) => fs.map((f) => `${f.category}:${f.text}`).sort();
const comuni = (t: string) => spans(organizationRules(t, []));

// 1. „Comune di / Gemeinde …“
assert.deepEqual(
  comuni('Il destinatario indicato è Comune di Isera. Die Gemeinde Bozen und il Comune di Primiero San Martino di Castrozza.'),
  ['org:Comune di Isera', 'org:Comune di Primiero San Martino di Castrozza', 'org:Gemeinde Bozen'].sort(),
);
assert.deepEqual(comuni('Atto del COMUNE DI ISERA e del Comune d’Aosta.'), ['org:COMUNE DI ISERA', 'org:Comune d’Aosta']);
assert.deepEqual(comuni("Atto del Comune d'Aosta."), ["org:Comune d'Aosta"]);
assert.deepEqual(comuni('Il comune di residenza è indicato sotto.'), [], 'kein Gemeindename');
assert.deepEqual(comuni('un comune di cento abitanti, il comune di vita'), [], 'Gemeindenamen nur großgeschrieben');
assert.deepEqual(comuni('Comune di Iseratal'), [], 'nur ganze Namen');
assert.deepEqual(comuni('Comune di\nIsera'), [], 'nicht über Zeilen');
assert.deepEqual(comuni('Die Gemeinde hat beschlossen. Pfarrgemeinde Bozen.'), []);

// 2. Rechtsform am Ende ist nie Person
let t = 'La fornitura è intestata a VALBRUNA TECH S.R.L. e firmata da Lena Moscon.';
assert.deepEqual(spans(organizationRules(t, [at(t, 'VALBRUNA TECH S.R.L.', 'person'), at(t, 'Lena Moscon', 'person')])),
  ['org:VALBRUNA TECH S.R.L.', 'person:Lena Moscon']);
t = 'Gesellschafter ist die Lärchenhof KG mit Sitz in Brixen.';
assert.deepEqual(spans(organizationRules(t, [at(t, 'Lärchenhof KG', 'person')])), ['org:Lärchenhof KG']);
for (const name of ['Agata Kgosi', 'Anna Spa', 'Luca Sas', 'Max OG Huber', 'Mario Rossi (AG)']) {
  t = `Firmato: ${name}.`;
  assert.deepEqual(spans(organizationRules(t, [at(t, name, 'person')])), [`person:${name}`], name);
}

// 3. Verlängerung über Zusätze, nie in den nächsten Satz
const grow = (text: string, part: string) => organizationRules(text, [at(text, part, 'org')])[0]!.text;
assert.equal(grow('Offerta di ORTIVAL S.A.S. DI MORANDINI PAOLO & C. allegata.', 'ORTIVAL S.A.S.'), 'ORTIVAL S.A.S. DI MORANDINI PAOLO & C.');
assert.equal(grow('Offerta di ORTIVAL S.A.S. DI MORANDINI PAOLO & C. Una copia segue.', 'ORTIVAL S.A.S.'), 'ORTIVAL S.A.S. DI MORANDINI PAOLO & C.');
assert.equal(grow('Fornitore: ORTIVAL S.A.S. DI VERA ROSSI. Sul punto si rinvia.', 'ORTIVAL S.A.S.'), 'ORTIVAL S.A.S. DI VERA ROSSI');
assert.equal(grow('Vedi ORTIVAL S.N.C. DI SAVIO L. & C. Il resto segue.', 'ORTIVAL S.N.C.'), 'ORTIVAL S.N.C. DI SAVIO L. & C.');
assert.equal(grow('Vedi ORTIVAL S.N.C. DI ROSSI MARIO E Il resto segue.', 'ORTIVAL S.N.C.'), 'ORTIVAL S.N.C. DI ROSSI MARIO');
assert.equal(grow('Offerta di Ortival S.n.c. di Morandini Paolo e Sara & C. allegata.', 'Ortival S.n.c.'), 'Ortival S.n.c. di Morandini Paolo e Sara & C.');
assert.equal(grow('Sede: Ortival S.a.s. di Rossi, Via Garibaldi 3.', 'Ortival S.a.s.'), 'Ortival S.a.s. di Rossi');
assert.equal(grow('Sede: Ortival S.a.s. di Rossi\nVia Roma 3.', 'Ortival S.a.s.'), 'Ortival S.a.s. di Rossi');
assert.equal(grow('Sede: Ortival S.a.s. di Trento, Via Roma 3.', 'Ortival S.a.s.'), 'Ortival S.a.s.', 'Ort ist kein Gesellschafter');
assert.equal(grow('Creditore è BRENTALUX S.P.A. IN LIQUIDAZIONE, con sede a Padova.', 'BRENTALUX S.P.A.'), 'BRENTALUX S.P.A. IN LIQUIDAZIONE');
assert.equal(grow('Cliente: PRATOVERDE S.R.L. SEMPLIFICATA.', 'PRATOVERDE S.R.L.'), 'PRATOVERDE S.R.L. SEMPLIFICATA');
assert.equal(grow('Parte: CORVARA SERVIZI S.R.L. IN SIGLA "CS S.R.L." e altri.', 'CORVARA SERVIZI S.R.L.'), 'CORVARA SERVIZI S.R.L. IN SIGLA "CS S.R.L."');
assert.equal(grow('Parte: CORVARA S.R.L. IN SIGLA "L\'ARCO S.R.L." e altri.', 'CORVARA S.R.L.'), 'CORVARA S.R.L. IN SIGLA "L\'ARCO S.R.L."');
assert.equal(grow('Parte: CORVARA S.R.L. IN SIGLA "CS S.R.L. e altri senza chiusura', 'CORVARA S.R.L.'), 'CORVARA S.R.L.', 'ohne Schlusszeichen keine Verlängerung');
assert.equal(grow('Studio: MULTIVAL S.R.L. STP con sede a Verona.', 'MULTIVAL S.R.L.'), 'MULTIVAL S.R.L. STP');
assert.equal(grow('Rechnung von ALTEMAR S.R.L. liegt bei', 'ALTEMAR S.R.L'), 'ALTEMAR S.R.L.');
assert.equal(grow('Vertrag mit Mair GmbH di Bolzano.', 'Mair GmbH'), 'Mair GmbH', 'kein „di“-Zusatz nach GmbH');
assert.equal(grow('Il contratto di ORTIVAL S.A.S. è scaduto.', 'ORTIVAL S.A.S.'), 'ORTIVAL S.A.S.', 'ohne Zusatz unverändert');
const list = 'Soci: ORTIVAL S.A.S. DI ' + Array.from({ length: 50 }, (_, i) => `NOME${String.fromCharCode(65 + (i % 26))}`).join(', ');
assert.ok(grow(list, 'ORTIVAL S.A.S.').length < 80, 'keine Listen über Kommas');

// Eigene Markierungen und Bibliothek bleiben, und gleichlange Modelltreffer überdecken sie nicht
t = 'Contatto: ROSSANA S.R.L.';
assert.deepEqual(spans(organizationRules(t, [at(t, 'ROSSANA S.R.L.', 'person', 'manual'), at(t, 'ROSSANA S.R.L.', 'person', 'library')])),
  ['person:ROSSANA S.R.L.', 'person:ROSSANA S.R.L.']);
t = 'Lo Studio Rivabella S.A.S. di Morandini Paolo & C. ha risposto.';
const kept = organizationRules(t, [at(t, 'Studio Rivabella S.A.S.', 'org', 'library'), at(t, 'Studio Rivabella S.A.S.', 'org')]);
assert.deepEqual(spans(kept), ['org:Studio Rivabella S.A.S.', 'org:Studio Rivabella S.A.S.'], 'Bibliothek nicht verdrängt');
console.log('Organisationsregeln geprüft.');

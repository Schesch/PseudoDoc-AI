/** Isolierte Logikprüfung im Browser. Treffer künstlich gesetzt, keine Messung der Modellqualität. */
import { inBrowser } from './browser.mjs';
import { expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFile, mkdtemp, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pdf, word, root } from './samples.mjs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
const require = createRequire(import.meta.url);
const storage = require('../store.cjs');
const dir = await mkdtemp(join(root, 'store-'));
let broken = false;
const save = async (path, data) => {
  if (broken) throw Error('ENOSPC');
  await writeFile(path, data, { flag: 'wx', mode: 0o600 });
};
const store = storage(dir, save),
  state = (await store.load()).data;
await Promise.all([store.save({ ...state, projects: ['synthetic'] }, 1), store.save(state, 2)]);
broken = true;
assert((await store.save({ ...state, projects: ['failed'] }, 3)).error);
const file = join(dir, 'LocalWorkspace/workspace.pdlocal');
assert.equal((await stat(file)).mode & 0o777, 0o600);
await writeFile(file + '.writing', 'incomplete');
assert.deepEqual((await storage(dir, save).load()).data, state);
await writeFile(file, 'bad');
assert((await storage(dir, save).load()).error);
await inBrowser(async (page) => {
  const mixed = unzipSync(word());
  const key = 'word/document.xml';
  mixed[key] = strToU8(
    strFromU8(mixed[key]).replace('Nora Waldhain', 'Nora Wa</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>ldhain'),
  );
  // Wenig komprimierbarer synthetischer Text, damit der ZIP-Schutz nicht vorher greift.
  let seed = 92;
  const chars = Array.from({ length: 60001 }, () =>
    String.fromCharCode(65 + ((((seed = Math.imul(seed, 1664525) + 1013904223) | 0) >>> 24) % 26)),
  ).join('');
  const limitWords = [60000, 60001].map((n) => [
    ...word('', chars.slice(0, n - 'La signora  ha ricevuto la consegna.'.length)),
  ]);
  const report = await page.evaluate(
    async ({ pdf, word, limitWords }) => {
      const f = fixture,
        t = f.translator('de'),
        scheme = f.defaults().main,
        p = f.folder('A', 'de');
      const tests = [];
      function check(ok, label) {
        if (!ok) throw Error(label);
        tests.push(label);
      }
      async function blocked(fn, label) {
        try {
          await fn();
        } catch {
          tests.push(label);
          return;
        }
        throw Error(label);
      }
      const input = async (raw, name) => {
        const d = await f.inspect({ bytes: Uint8Array.from(raw), name }, scheme, false);
        d.modelResults = { gliner: d.pages.map(() => []) };
        return d;
      };
      const d = await input(pdf, 'Bericht.pdf'),
        w = await input(word, 'Brief.docx');
      async function limited(run, reason, label) {
        try {
          await run();
        } catch (e) {
          check(f.reason(e) === reason, label + ' (' + f.reason(e) + ')');
          return;
        }
        throw Error(label);
      }
      const sheet = f.plan(d.pages[0], [], []);
      const many = (n) => input(f.makePdf(Array(n).fill(sheet)), 'Seiten.pdf');
      check((await many(30)).pages.length === 30, '30 Seiten gelesen');
      await limited(() => many(31), 'pages', '31 Seiten gesperrt');
      check(f.pageText(await input(limitWords[0], 'Lang.docx'), 0).length === 60000, '60.000 Zeichen gelesen');
      await limited(() => input(limitWords[1], 'Lang.docx'), 'resources', '60.001 Zeichen gesperrt');
      await limited(() => input(new Uint8Array(10000001), 'Gross.pdf'), 'size', 'Über 10 MB gesperrt');
      p.terms = [
        { name: 'Nora Waldhain', category: 'person', id: '1' },
        { name: 'Bozen', category: 'place', id: '2', mode: 'keep' },
      ];
      const global = [
        { name: 'Nora Waldhain', category: 'org', mode: 'alias', id: '3' },
        { name: 'Bozen', category: 'place', mode: 'redact', id: '4' },
      ];
      f.assign(p, [d, w], global, scheme);
      p.docs = [d, w];
      const person = d.marks.find((m) => m.text === 'Nora Waldhain');
      check(
        person?.category === 'person' && person.mode === 'alias' && person.origin === 'project',
        'Projekt vor global und leere Behandlung',
      );
      check(f.textFor(d, t).includes('Bozen'), 'Unverändert');
      check(f.textFor(w, t).includes('[' + person.entity.alias + ']'), 'DE/IT und Run-Grenze');
      const edited = f.manual(p, d, [person], 'person', 'keep');
      f.assign(p, [edited], global, scheme);
      check(f.textFor(edited, t).includes('Nora Waldhain'), 'manuell vor Projekt');
      const cut = f.manual(
        p,
        d,
        [{ page: person.page, start: person.start, end: person.start + 4 }],
        'person',
        'keep',
      );
      const remainder = f.manual(
        { ...p, docs: [cut, w] },
        cut,
        [{ page: person.page, start: person.start + 5, end: person.end }],
        'person',
        'alias',
      );
      check(
        remainder.marks.find((m) => m.text === 'Waldhain').entity.alias !== person.entity.alias,
        'Nachname bleibt getrennt',
      );
      const area = { id: 'a', page: 0, x: 0, y: 0, w: 1, h: 1, keys: [f.key(person)] };
      check(!f.textFor({ ...edited, areas: [area] }, t).includes('Waldhain'), 'Fläche vor manuell');
      const skew = structuredClone(edited);
      Object.assign(skew.pages[0].geometry.rows[0], { angle: 30, uncertain: true });
      const offsetMask = { ...area, x: 0.79, y: 0.81, w: 0.08, h: 0.04, keys: [] };
      await blocked(() => f.pdfKeys(skew.pages[0], offsetMask), 'Schräglage vor Rechteckprüfung');
      await blocked(
        () => f.textFor({ ...skew, areas: [offsetMask] }, t),
        'Keine Textfreigabe bei unklarer Flächenzuordnung',
      );
      const mask = { ...area, keys: ['0/0/4', '0/3/13'] };
      check(!f.textFor({ ...edited, areas: [mask] }, t).includes('Waldhain'), 'Überlappung');
      await blocked(() => f.textFor({ ...d, modelResults: {} }, t), 'Kein KI-Text bei fehlendem Modelllauf');
      await f.produce(w, false);
      await f.produce(d, false);
      for (const doc of [d, w]) {
        let injected = false;
        await blocked(
          () =>
            f.produce(doc, false, (bytes) => {
              bytes.set(doc.raw.slice(0, 128));
              injected = true;
            }),
          'Originalteile abgewiesen ' + doc.format,
        );
        check(injected, 'Eingriff nach Erstellung ' + doc.format);
      }
      await blocked(() => f.produce({ ...d, hash: 'invalid' }, false), 'falsche Quelle');
      const pass = 'beispiel-12345';
      const old = f.emptyProject('Archiv', '', 'south');
      old.docs = [d];
      const record = f.projectRecord(old);
      record.project.models.push('bards');
      const header = new TextEncoder().encode('PDPRO01\n');
      const legacyFile = new File(
        [await f.sealPayload(new TextEncoder().encode(JSON.stringify(record)), pass, header)],
        'old.pdpro',
      );
      await blocked(() => f.importArchive(legacyFile, pass, 'de', scheme, []), 'Altprojekt ohne Original');
      await blocked(
        () => f.importArchive(legacyFile, pass, 'de', scheme, [], [new File([w.raw], 'wrong.docx')]),
        'falsche Zuordnung',
      );
      const sealed = await f.archive(p, pass, w);
      const inner = await f.openPayload(
        new File([sealed], 'x'),
        pass,
        new TextEncoder().encode('PDPRO02\n'),
        70000000,
      );
      check(
        inner.docs.length === 1 &&
          !JSON.stringify(inner).includes('Bozen') &&
          !JSON.stringify(inner).includes('Bericht.pdf'),
        'Einzelpaket isoliert',
      );
      const table = await f.readTable(
        new File(
          [
            '\uFEFFWert,Kategorie,Behandlung\n"Ähre, ""Ost""",person,keep\n0012,id,\n0012,id,redact\n0012,id,\nFehler,xx,alias',
          ],
          'a.csv',
        ),
        [],
      );
      check(
        table.map((x) => x.status).join() === 'ok,ok,conflict,duplicate,invalid' && table[1].name === '0012',
        'CSV/BOM/Nullen/Konflikt',
      );
      for (const format of ['csv', 'xlsx']) {
        const source = [{ name: '=1+2', category: 'other', id: '5' }];
        const dest = await f.readTable(new File([f.tableFile(source, format, t)], 'b.' + format), []);
        check(dest[0].name === '=1+2', 'Formel als Text ' + format);
      }
      return tests;
    },
    { pdf: [...pdf], word: [...zipSync(mixed)], limitWords },
  );
  console.log(report.join(', '));
  expect(report.length).toBeGreaterThan(12);
});

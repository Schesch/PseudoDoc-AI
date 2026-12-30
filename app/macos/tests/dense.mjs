/** Gleiche Treffer mit und ohne das Platzhalterregister des alten Prototyps. */
import assert from 'node:assert/strict';
import { inBrowser } from './browser.mjs';
import { word } from './samples.mjs';

await inBrowser(async (page) => {
  const cases = await page.evaluate(
    async (data) => {
      const f = fixture;
      const p = f.folder('Probe', 'de');
      const docs = [];
      for (const raw of data) {
        const d = await f.inspect(
          { name: 'Test.docx', bytes: new Uint8Array(raw) },
          f.defaults().main,
          false,
        );
        const start = f.pageText(d, 0).indexOf('Nora Waldhain');
        d.modelResults = {
          gliner: [
            docs.length
              ? []
              : [{ start, end: start + 13, text: 'Nora Waldhain', category: 'person', sources: ['gliner'] }],
          ],
        };
        docs.push(d);
      }
      const base = { ...f.emptyProject('', '', 'south'), docs, models: ['gliner'], packs: [] };
      const previous = f.indexProject(base, []);
      const compact = ({ page, start, end, category, sources }) => [page, start, end, category, sources];
      const expected = docs.map((d) => f.hitsFor(d, previous, []).map(compact));
      const actual = docs.map((d) => f.desktopFindings(d, base).map(compact));
      p.terms = [{ id: '1', name: 'Nora Waldhain', category: 'person', mode: 'alias' }];
      f.assign(p, docs, [{ ...p.terms[0], mode: 'keep' }], f.defaults().main);
      return {
        expected,
        actual,
        aliases: docs.map((d) => d.marks.find((m) => m.text === 'Nora Waldhain')?.entity.alias),
      };
    },
    [Array.from(word()), Array.from(word('', 'Nora Waldhain 31.12.2025 100,00 EUR'))],
  );
  assert.deepEqual(cases.actual, cases.expected);
  assert.deepEqual(cases.aliases, ['Person A', 'Person A']);
});

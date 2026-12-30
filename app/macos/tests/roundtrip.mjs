/** Word sortiert Kopfzeilen und Notenteile im ZIP anders als unser Writer. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inBrowser } from './browser.mjs';
await inBrowser(async (page) => {
  const name = 'msword-roundtrip.docx';
  const data = await readFile(new URL('../../../fixtures/word/' + name, import.meta.url));
  for (const profile of ['redact', 'alias', 'custom']) {
    const status = await page.evaluate(
      async ({ bytes, name, profile }) => {
        const f = fixture;
        const scheme = { ...f.defaults().main, profile };
        const d = await f.inspect({ name, bytes: Uint8Array.from(bytes) }, scheme, false);
        d.modelResults = { gliner: d.pages.map(() => []) };
        const p = f.folder('Probe', 'de');
        p.terms = [{ id: '1', name: 'Nora Bellini', category: 'person' }];
        f.assign(p, [d], [], scheme);
        const output = await f.produce(d, false);
        const copy = await f.readWord(output);
        return {
          sections: copy.sections.length,
          marked: d.marks.length,
          remaining: copy.sections.some((s) => s.text.includes('Nora Bellini')),
        };
      },
      { name, bytes: [...data], profile },
    );
    assert.deepEqual(status, { sections: 5, marked: 1, remaining: false });
  }
});

/** Synthetische Zeichenabstände, unsichtbare Links und manipulierte Endbytes. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inBrowser } from './browser.mjs';
import { digital, pdf } from '../../pro/tools/synthetic-pdf.mjs';

function type3() {
  const stream = (s) => '<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream';
  return pdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 540] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type3 /Name /F /FontBBox [-400 -400 900 1800] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /A 6 0 R >> /Encoding << /Type /Encoding /Differences [65 /A] >> /FirstChar 65 /LastChar 65 /Widths [600] /Resources << >> >>',
    stream('BT /F 18 Tf 1 0 0 1 30 400 Tm (AAA) Tj ET'),
    stream('600 0 d0 -400 -400 1300 2200 re f'),
  ]);
}
await inBrowser(async (page) => {
  // Diese Type-3-Schrift zeichnet Pfade über die Zeichenbox hinaus.
  const unverified = await page.evaluate(
    async (data) => {
      const f = fixture,
        scheme = f.defaults().main;
      const d = await f.inspect({ name: 'Test.pdf', bytes: Uint8Array.from(data) }, scheme, false);
      d.modelResults = { gliner: [[]] };
      const p = f.folder('Probe', 'de');
      p.terms = [{ name: 'AAA', category: 'person', id: '1', mode: 'redact' }];
      f.assign(p, [d], [], scheme);
      if (d.pages[0].vector || d.marks.length !== 1) return 'fixture';
      try {
        await f.produce(d, true);
        return 'unguarded';
      } catch (e) {
        return f.reason(e);
      }
    },
    [...type3()],
  );
  assert.equal(unverified, 'geometry');
  const blanks = await page.evaluate(
    async (data) => {
      const f = fixture,
        scheme = f.defaults().main;
      const d = await f.inspect({ name: 'Test.pdf', bytes: Uint8Array.from(data) }, scheme, false);
      d.modelResults = { gliner: [[]] };
      const pg = d.pages[0],
        row = pg.geometry.rows[0];
      const pos = pg.lines[0].indexOf(' ');
      if (pos < 0 || pg.vector) return 'fixture';
      const box = f.lineRect(row, pg.lines[0], pos, pos + 1);
      const mask = {
        page: 0,
        id: '1',
        x: (box.x + box.w / 4) / 480,
        y: (box.y + box.h / 4) / 540,
        w: box.w / 960,
        h: box.h / 1080,
        keys: ['0/' + pos + '/' + (pos + 1)],
      };
      d.areas = [mask];
      const keys = f.pdfKeys(pg, mask);
      const output = await f.produce(d, true);
      const task = f.openPdf(output);
      try {
        const canvas = await f.pixels(await (await task.promise).getPage(1), 2);
        const data = canvas
          .getContext('2d')
          .getImageData(Math.round(2 * box.x + box.w), Math.round(2 * box.y + box.h), 1, 1).data;
        return [keys.length, f.effective(d).length, ...data];
      } finally {
        await task.destroy();
      }
    },
    [...digital({ spacing: true, lines: ['A B'] })],
  );
  assert.deepEqual(blanks, [0, 0, 0, 0, 0, 255]);
  for (const link of ['none', 'plain', 'border', 'note']) {
    const input = digital({
      annotated: link !== 'none',
      spacing: true,
      link,
      lines: ['Vorher Nora Waldhain nachher', 'Lieferung'],
    });
    const result = await page.evaluate(
      async (data) => {
        const f = fixture;
        const scheme = f.defaults().main;
        let d;
        try {
          d = await f.inspect({ name: 'Probe.pdf', bytes: new Uint8Array(data) }, scheme, false);
        } catch (e) {
          return f.reason(e);
        }
        d.modelResults = { gliner: [[]] };
        const p = f.folder('Probe', 'de');
        p.terms = [{ id: '1', name: 'Nora Waldhain', category: 'person', mode: 'redact' }];
        f.assign(p, [d], [], scheme);
        if (d.marks.length !== 1 || d.pages[0].vector) return 'fixture';
        const [part] = f.segments(d.pages[0], d.marks[0]);
        const redacted = await f.produce(d, f.defaults().imageFallback);
        const task = f.openPdf(redacted);
        const page = await (await task.promise).getPage(1);
        const canvas = await f.pixels(page, 2);
        const rect = part.box;
        const rgb = canvas
          .getContext('2d')
          .getImageData(
            Math.ceil(rect.x * 2) + 1,
            Math.ceil(rect.y * 2) + 1,
            Math.floor(rect.w * 2) - 2,
            Math.floor(rect.h * 2) - 2,
          ).data;
        if (!rgb.every((v, i) => i % 4 === 3 || v === 0)) return 'pixels';
        if (
          (await page.getAnnotations()).length ||
          (await page.getTextContent()).items.length ||
          new TextDecoder().decode(redacted).includes('example.invalid')
        )
          return 'leak';
        await task.destroy();
        d.marks[0].mode = 'alias';
        await f.produce(d, true);
        try {
          await f.produce(d, true, (bytes) => {
            bytes[0] = 0;
          });
          return 'tampered';
        } catch (e) {
          return f.reason(e);
        }
      },
      [...input],
    );
    assert.equal(result, ['border', 'note'].includes(link) ? 'forms' : 'pdf-check', link);
  }
  // Eingebettete Schriften mit Ligaturen und nicht gemalten Glyphen.
  for (const locale of ['de', 'it', 'en']) {
    const data = await readFile(
      new URL('../../../public/samples/kanzlei-brief-' + locale + '.pdf', import.meta.url),
    );
    const count = await page.evaluate(
      async (data) => {
        const f = fixture;
        const scheme = { ...f.defaults().main, profile: 'alias' };
        const d = await f.inspect({ name: 'Probe.pdf', bytes: new Uint8Array(data) }, scheme, false);
        d.modelResults = { gliner: d.pages.map(() => []) };
        f.assign(f.folder('Probe', 'de'), [d], [], scheme);
        await f.produce(d, true);
        return d.marks.length;
      },
      [...data],
    );
    assert(count > 30, locale);
  }
});

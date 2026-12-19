import { inflateSync } from 'node:zlib';
import { inBrowser } from './browser.mjs';
import { root } from './samples.mjs';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const dest = await mkdtemp(join(root, 'complex-'));
console.log(dest);
const inputs = [
  'Unterlegt.pdf',
  'Kontrast.pdf',
  'A4.pdf',
  'Satz.pdf',
  'Grenze.pdf',
  'Farbverlauf.pdf',
  'Sonderschrift.pdf',
  'Bericht.pdf',
  'Spalten.pdf',
  'Kopf.pdf',
  'Schrift.pdf',
  ...['invoice', 'letter', 'offer-logo-table', 'rotated', 'mixed', 'long'].map(
    (s) => '../../../fixtures/business/' + s + '.pdf',
  ),
];
const failures = [];
await inBrowser(async (page) => {
  for (const file of inputs) {
    const name = file.split('/').pop(),
      data = await readFile(join(root, file));
    const result = await page.evaluate(
      async ({ data, name }) => {
        const f = fixture,
          scheme = f.defaults().main,
          p = f.folder('Probe', 'de');
        let modes = [];
        try {
          const d = await f.inspect(
            { name, bytes: Uint8Array.from(atob(data), (s) => s.charCodeAt(0)) },
            scheme,
            false,
          );
          d.modelResults = { gliner: d.pages.map(() => []) };
          modes = d.pages.map((pg) => pg.decoration ?? (pg.vector ? 'native' : 'raster'));
          p.terms = [
            {
              name: 'Nora Waldhain',
              category: 'person',
              id: '1',
              mode: name === 'Kontrast.pdf' ? 'alias' : 'redact',
            },
          ];
          f.assign(p, [d], [], scheme);
          const bytes = await f.produce(d, name === 'Sonderschrift.pdf');
          let binary = '';
          for (let i = 0; i < bytes.length; i += 32000)
            binary += String.fromCharCode(...bytes.subarray(i, i + 32000));
          return { modes, output: btoa(binary) };
        } catch (e) {
          return { modes, error: f.reason(e) };
        }
      },
      { data: data.toString('base64'), name },
    );
    console.log(name, result.modes.join(','), result.error ?? 'OK');
    if (result.output) {
      const target = join(dest, name);
      await writeFile(target, Buffer.from(result.output, 'base64'));
      const text = execFileSync('pdftotext', [target, '-'], { encoding: 'utf8' });
      assert.doesNotMatch(text, /Waldhain/);
      if (['Unterlegt.pdf', 'Kontrast.pdf'].includes(file)) {
        assert.deepEqual(result.modes, ['paths']);
        const pdf = Buffer.from(result.output, 'base64').toString('ascii');
        const image = pdf.match(/\/Subtype \/Image \/Width 800 \/Height 640 [^\n]+\nstream\n([0-9A-F]+)>/);
        assert(image, 'Bei Überschneidung müssen die ursprünglichen Pfade entfallen');
        const rgb = inflateSync(Buffer.from(image[1], 'hex'));
        for (let y = 184; y < 199; y++)
          for (let x = 85; x < 104; x++) for (let i = 0; i < 3; i++) assert.equal(rgb[(800 * y + x) * 3 + i], 255);
        if (file === 'Kontrast.pdf') {
          assert.match(text, /Person A/);
          const pixels = execFileSync('pdftoppm', [
            '-singlefile',
            '-r',
            '144',
            '-x',
            '80',
            '-y',
            '180',
            '-W',
            '140',
            '-H',
            '22',
            target,
          ]);
          const body = pixels.subarray(-140 * 22 * 3);
          assert(
            body.filter((n) => n < 40).length > 100 && body.filter((n) => n > 245).length > 2000,
            'Schwarzer Alias auf hellem Grund',
          );
        }
      }
      if (file === 'Sonderschrift.pdf') {
        assert.deepEqual(result.modes, ['raster']);
        assert.equal(text.trim(), '');
      } else if (!file.startsWith('../')) {
        assert.match(text, /Lieferung/);
        if (file === 'Grenze.pdf') assert.equal(text.match(/Lieferung/g).length, 30);
      }
    } else failures.push(file);
  }
});
assert.deepEqual(failures, []);

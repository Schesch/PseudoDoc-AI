import { inBrowser } from './browser.mjs';
import { root, word } from './samples.mjs';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import assert from 'node:assert/strict';
const dest = await mkdtemp(join(root, 'office-')),
  failures = [];
console.log(dest);
const text = '<w:r><w:t>Lieferung</w:t></w:r>';
const test = (props, content = text) =>
  '<w:p><w:sdt><w:sdtPr>' + props + '</w:sdtPr><w:sdtContent>' + content + '</w:sdtContent></w:sdt></w:p>';
const control = word(test('<w:text/><w:alias w:val="Waldhain"/>'));
const active = unzipSync(control);
active['word/vbaProject.bin'] = strToU8('synthetic');
const flat =
  '<?mso-application progid="Word.Document"?><pkg:package xmlns:pkg="http://schemas.microsoft.com/office/2006/xmlPackage">' +
  Object.entries(unzipSync(control))
    .filter(([k]) => k !== '[Content_Types].xml')
    .map(
      ([key, data]) =>
        '<pkg:part pkg:name="/' +
        key +
        '" pkg:contentType="application/vnd.openxmlformats-' +
        (key.endsWith('.rels') ? 'package.relationships' : 'officedocument.wordprocessingml.document.main') +
        '+xml"><pkg:xmlData>' +
        strFromU8(data) +
        '</pkg:xmlData></pkg:part>',
    )
    .join('') +
  '</pkg:package>';
await writeFile(join(root, 'Paket.xml'), flat);
const strict = unzipSync(control);
for (const key of Object.keys(strict)) {
  strict[key] = strToU8(
    strFromU8(strict[key])
      .replaceAll(
        'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
        'http://purl.oclc.org/ooxml/wordprocessingml/main',
      )
      .replaceAll(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'http://purl.oclc.org/ooxml/officeDocument/relationships',
      ),
  );
}
await writeFile(join(root, 'Strict.docx'), zipSync(strict));
const items = [
  ['Strict.docx'],
  ['Paket.xml'],
  ['Fremd.xml', strToU8('<other/>'), true],
  ['Pfad.xml', strToU8(flat.replace('/word/document.xml', '/../word/document.xml')), true],
  ['Vertrag.docx'],
  ['Vorlage.dotx'],
  ['Tabelle.docx'],
  ['Umbruch.docx'],
  ['Liste.docx'],
  ['Abschnitte.docx'],
  ['Formular.docx', control],
  ['Datenbindung.docx', word(test('<w:dataBinding/>')), true],
  ['Aktiv.dotx', zipSync(active), true],
  ['Verwaist.docx', word('<w:tbl><w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc></w:tr></w:tbl>'), true],
  ['Aenderung.docx', word('<w:p><w:del>' + text + '</w:del></w:p>'), true],
  ['Feld.docx', word('<w:p><w:fldSimple w:instr="MERGEFIELD Name">' + text + '</w:fldSimple></w:p>'), true],
  ['Versteckt.docx', word('<w:p><w:r><w:rPr><w:vanish/></w:rPr><w:t>Text</w:t></w:r></w:p>'), true],
];
await inBrowser(async (page) => {
  for (const [name, bytes, blocked] of items) {
    const data = Buffer.from(bytes ?? (await readFile(join(root, name))));
    const out = await page.evaluate(
      async ({ data, name }) => {
        const f = fixture,
          scheme = f.defaults().main,
          p = f.folder('Probe', 'de');
        const raw = Uint8Array.from(atob(data), (s) => s.charCodeAt(0));
        try {
          await f.readWord(raw);
          const d = await f.inspect({ name, bytes: raw }, scheme, false);
          d.modelResults = { gliner: d.pages.map(() => []) };
          p.terms = [{ name: 'Nora Waldhain', category: 'person', id: '1', mode: 'redact' }];
          if (name === 'Liste.docx') p.terms.push({ name: '1.', category: 'id', id: '2', mode: 'redact' });
          f.assign(p, [d], [], scheme);
          const bytes = await f.produce(d, false);
          let s = '';
          for (let i = 0; i < bytes.length; i += 32000) s += String.fromCharCode(...bytes.subarray(i, i + 32000));
          return { output: btoa(s) };
        } catch (e) {
          return { error: f.reason(e), source: e.stack.split('\n').slice(1, 5).join(' ').slice(0, 240) };
        }
      },
      { data: data.toString('base64'), name },
    );
    console.log(name, out.error ?? 'OK', out.error && !blocked ? out.source : '');
    if (!!out.error !== !!blocked) failures.push(name);
    if (out.output) {
      const buf = Buffer.from(out.output, 'base64'),
        files = unzipSync(buf);
      const xml = Object.keys(files)
        .filter((k) => k.endsWith('.xml'))
        .map((k) => strFromU8(files[k]))
        .join('');
      assert.doesNotMatch(xml, /Waldhain|<w:sdt|template.main/);
      assert.match(xml, /Lieferung/);
      await writeFile(join(dest, name.replace(/\.(dotx|xml)$/, '.docx')), buf);
    }
  }
});
assert.deepEqual(failures, []);

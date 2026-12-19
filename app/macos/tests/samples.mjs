import { zipSync, strToU8, zlibSync } from 'fflate';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { digital } from '../../pro/tools/synthetic-pdf.mjs';
export const root = fileURLToPath(new URL('../.work/', import.meta.url));
export const dir = join(root, 'Auswahl');
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rel = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xml = (s) => strToU8(s);
const para = (s) => '<w:p><w:r><w:t>' + s + '</w:t></w:r></w:p>';
export function word(extra = '', name = 'Nora Waldhain') {
  const parts = {
    '[Content_Types].xml': xml(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': xml(
      '<Relationships xmlns="' +
        rel +
        '"><Relationship Id="root" Type="' +
        r +
        '/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': xml(
      '<w:document xmlns:w="' +
        w +
        '"><w:body>' +
        para('La signora ' + name + ' ha ricevuto la consegna.') +
        extra +
        '<w:sectPr/></w:body></w:document>',
    ),
  };
  return zipSync(parts);
}
export const pdf = digital({
  lines: [
    'Nora Waldhain wohnt in der Lindenallee 17 in Bozen.',
    'Die Lieferung ist bereit.',
    'Akzentfeld Akzentfeld',
  ],
});
await mkdir(dir, { recursive: true });
for (let i = 0; i < 10; i++)
  await writeFile(join(dir, 'Test ' + i + (i % 2 ? '.docx' : '.pdf')), i % 2 ? word() : pdf);

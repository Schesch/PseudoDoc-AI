import { zipSync, strToU8 } from 'fflate';
import { readWordZip } from '../../../src/docx/zip';
import { parseXml } from '../../../src/docx/xml';
import { categories, categoryName, normalize, uuid, type Term, type Translate } from '../../pro/src/types';
import { description, modes, translator } from './core';
const ss = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
const esc = (x: string) => x.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const example: Term[] = [
  { id: '1', name: 'Alva Fichtenau', category: 'person', mode: 'alias' },
  { id: '2', name: 'Musterbogen GmbH', category: 'org', mode: 'redact' },
  { id: '3', name: 'Beispielstadt', category: 'place', mode: 'keep' },
];
export function tableFile(terms: Term[], format: 'csv' | 'xlsx', t: Translate) {
  const rows = [
    [
      t('Wert', 'Valore', 'Value'),
      t('Kategorie', 'Categoria', 'Category'),
      t('Behandlung', 'Trattamento', 'Treatment'),
    ],
    ...terms.map((x) => [x.name, categoryName(x.category, t), x.mode ? description(x.mode, t) : '']),
  ];
  if (format === 'csv')
    return strToU8(
      '\uFEFF' +
        rows
          .map((row) =>
            row
              .map((v) => '"' + (/^[\s]*[=+\-@'\t\r]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"')
              .join(';'),
          )
          .join('\r\n'),
    );
  const cells = rows
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map(
            (v, j) =>
              '<c r="' +
              'ABC'[j] +
              (i + 1) +
              '" t="inlineStr"><is><t xml:space="preserve">' +
              esc(v) +
              '</t></is></c>',
          )
          .join('') +
        '</row>',
    )
    .join('');
  const relation = (id: string, kind: string, target: string) =>
    strToU8(
      '<Relationships xmlns="' +
        pkg +
        '"><Relationship Id="' +
        id +
        '" Type="' +
        rel +
        '/' +
        kind +
        '" Target="' +
        target +
        '"/></Relationships>',
    );
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    '_rels/.rels': relation('root', 'officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="' +
        ss +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="PseudoDoc" sheetId="1" r:id="sheet1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': relation('sheet1', 'worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet xmlns="' +
        ss +
        '"><cols><col min="1" max="3" width="32" customWidth="1"/></cols><sheetData>' +
        cells +
        '</sheetData></worksheet>',
    ),
  });
}
function csv(text: string) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const delimiter = lines[0]?.includes(';') ? ';' : ',';
  return lines.map((line) => {
    let field = '',
      quoted = false;
    const cols: string[] = [];
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') {
        if (quoted && line[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = !quoted;
      } else if (!quoted && line[i] === delimiter) {
        cols.push(field.trim());
        field = '';
      } else field += line[i];
    }
    cols.push(field.trim());
    if (quoted) return ['', '?'];
    if (/^'[\s]*[=+\-@']/.test(cols[0]!)) cols[0] = cols[0]!.slice(1);
    return cols;
  });
}
async function xlsx(bytes: Uint8Array) {
  const files = await readWordZip(bytes, AbortSignal.timeout(30000));
  const docs = new Map<string, ReturnType<typeof parseXml>>();
  for (const [name, part] of files) {
    if (!/\.(xml|rels)$/i.test(name) || /externalLinks|vba|macrosheet|embeddings|connections/i.test(name))
      throw Error('active');
    const xml = parseXml(part);
    for (const node of Array.from(xml.getElementsByTagName('*'))) {
      if (
        ['f', 'formula', 'externalReference'].includes(node.localName ?? '') ||
        node.getAttribute('TargetMode') === 'External' ||
        /macroEnabled/i.test(node.getAttribute('ContentType') ?? '') ||
        /^[a-z]+:|^\/\//i.test(node.getAttribute('Target') ?? '')
      )
        throw Error('active');
    }
    docs.set(name, xml);
  }
  const sheet = docs.get('xl/worksheets/sheet1.xml');
  if (!sheet || docs.get('xl/workbook.xml')?.getElementsByTagNameNS(ss, 'sheet').length !== 1)
    throw Error('format');
  const strings = Array.from(
    docs.get('xl/sharedStrings.xml')?.getElementsByTagNameNS(ss, 'si') ?? [],
    (n) => n.textContent ?? '',
  );
  const rows: string[][] = [];
  for (const row of Array.from(sheet.getElementsByTagNameNS(ss, 'row'))) {
    const n = Number(row.getAttribute('r') || rows.length + 1);
    if (!Number.isInteger(n) || n < 1 || n > 1001 || rows[n - 1]) throw Error('resources');
    const cells: string[] = [];
    for (const c of Array.from(row.getElementsByTagNameNS(ss, 'c'))) {
      const col = (c.getAttribute('r') || '').match(/^([A-C])\d+$/)?.[1];
      if (!col) throw Error('format');
      const value = c.textContent ?? '';
      cells[col.charCodeAt(0) - 65] = c.getAttribute('t') === 's' ? (strings[Number(value)] ?? '') : value;
    }
    rows[n - 1] = cells;
  }
  return rows;
}
const langs = [translator('de'), translator('it'), translator('en')];
export type Diff = {
  line: number;
  value?: Term;
  name: string;
  status: 'ok' | 'duplicate' | 'conflict' | 'invalid';
};
export function preview(rows: string[][], existing: Term[]) {
  const known = new Map(existing.map((v) => [normalize(v.name), v]));
  const results: Diff[] = [];
  rows.forEach((cols, i) => {
    const [name = '', cat = '', treatment = ''] = cols.map((x) => x.trim());
    if (
      !cols.some(Boolean) ||
      (!i && /^(wert|valore|value|name|begriff|term|termine)$/i.test(name) && !categories.includes(cat as never))
    )
      return;
    if (results.length >= 1000) throw Error('resources');
    const category = categories.find(
      (c) => c === cat || langs.some((t) => normalize(categoryName(c, t)) === normalize(cat)),
    );
    const mode = modes.find(
      (m) => m === treatment || langs.some((t) => normalize(description(m, t)) === normalize(treatment)),
    );
    if (
      cols.length > 3 ||
      !name ||
      name.length > 100 ||
      /[\x00-\x1f]/.test(name) ||
      !category ||
      (!mode && treatment)
    ) {
      results.push({ name, line: i + 1, status: 'invalid' });
      return;
    }
    const value = { name, category, mode, id: uuid() },
      prev = known.get(normalize(name));
    const status = !prev ? 'ok' : prev.category === category && prev.mode === mode ? 'duplicate' : 'conflict';
    if (!prev) known.set(normalize(name), value);
    results.push({ name, value, line: i + 1, status });
  });
  return results;
}
export async function readTable(file: File, existing: Term[]) {
  if (file.size > 3000000) throw Error('resources');
  const raw = new Uint8Array(await file.arrayBuffer());
  return preview(
    /\.xlsx$/i.test(file.name) ? await xlsx(raw) : csv(new TextDecoder('utf-8', { fatal: true }).decode(raw)),
    existing,
  );
}

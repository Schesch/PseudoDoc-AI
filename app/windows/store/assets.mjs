/** Ausschließlich das vorhandene PseudoDoc-Logo in den Größen für Windows ausgeben. */
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const local = createRequire(new URL('../.work/package.json', import.meta.url));
const { Resvg } = local('@resvg/resvg-js');
const source = readFileSync(new URL('../../../src/brand/pseudodoc-logo.svg', import.meta.url), 'utf8');
const logo = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' +
  '<rect width="256" height="256" rx="50" fill="#f2f4f6"/>' + source + '</svg>';
const dir = process.argv[2];
mkdirSync(dir, { recursive: true });
const assets = process.argv[3] === 'listing' ? { PseudoDoc: 300, 'PseudoDoc-HighResolution': 1080 } :
  { StoreLogo: 50, Square44x44Logo: 44, Square150x150Logo: 150 };
for (const [name, width] of Object.entries(assets)) {
  const png = new Resvg(logo, { fitTo: { mode: 'width', value: width } }).render().asPng();
  writeFileSync(join(dir, name + '.png'), png);
}

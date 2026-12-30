import { brandIcon } from '../../scripts/brand-icon.mjs';
// Das signaturfreie interne Paket erhält App-Symbol und Versionsfelder.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(new URL('./.work/package.json', import.meta.url));
const { NtExecutable, NtExecutableResource, Resource, Data } = await import(pathToFileURL(require.resolve('resedit')));
const { Resvg } = require('@resvg/resvg-js');
const svg = brandIcon(readFileSync(new URL('../../src/brand/pseudodoc-symbol.svg', import.meta.url), 'utf8'));
const sizes = [16, 24, 32, 48, 64, 128, 256];
const table = Buffer.alloc(6 + sizes.length * 16);
table.writeUInt16LE(1, 2);
table.writeUInt16LE(sizes.length, 4);
let offset = table.length;
const icons = sizes.map((width, i) => {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  const pos = 6 + i * 16;
  table[pos] = table[pos + 1] = width % 256;
  table.writeUInt16LE(1, pos + 4);
  table.writeUInt16LE(32, pos + 6);
  table.writeUInt32LE(png.length, pos + 8);
  table.writeUInt32LE(offset, pos + 12);
  offset += png.length;
  return png;
});
const ico = Buffer.concat([table,...icons]);
writeFileSync(new URL('./.work/PseudoDoc.ico', import.meta.url), ico);
const exe = NtExecutable.from(readFileSync(process.argv[2]), { ignoreCert: true });
const res = NtExecutableResource.from(exe);
const data = Data.IconFile.from(ico);
for (const group of Resource.IconGroupEntry.fromEntries(res.entries)) {
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, data.icons.map(i => i.data));
}
const version = process.argv[3];
for (const info of Resource.VersionInfo.fromEntries(res.entries)) {
  info.setFileVersion(...version.split('-')[0].split('.').map(Number), 1);
  info.setProductVersion(...version.split('-')[0].split('.').map(Number), 1);
  for (const lang of info.getAllLanguagesForStringValues()) {
    info.setStringValues(lang, {
      CompanyName: 'Dr. Alex Laimer', ProductName: 'PseudoDoc Desktop', FileDescription: 'PseudoDoc Desktop',
      InternalName: 'PseudoDoc', OriginalFilename: 'PseudoDoc.exe', FileVersion: version, ProductVersion: version,
    });
  }
  info.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
writeFileSync(process.argv[2], Buffer.from(exe.generate()));

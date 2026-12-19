// Download nur als Buildschritt, mit festen Hashes. Öffentliche Neuberechnung siehe docs/build.md.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { downloadFile } from './download-artifact.mjs';
const web = JSON.parse(await readFile('scripts/browser-models.json', 'utf8')).models.find(m => m.key === 'gliner-2.5');
const ocr = JSON.parse(await readFile('scripts/ocr-models.json','utf8'));
for (const f of [...web.files.map(file => ({...file,path:'models/'+web.id+'/'+file.path})),
  ...ocr.files.map(file => ({...file,path:'ocr/lang/'+file.language+'.traineddata'}))]) {
  await downloadFile('https://pseudodoc.org/'+f.path, resolve('public',f.path), f);
}
await import('./prepare-assets.mjs');

import { readFile, mkdir, copyFile, stat, rename } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { downloadFile } from './download-artifact.mjs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '..');
const models = JSON.parse(await readFile(resolve(root, 'scripts/browser-models.json'), 'utf8'));
const ocr = JSON.parse(await readFile(resolve(root, 'scripts/ocr-models.json'), 'utf8'));
const args = process.argv.slice(2);
if (args.length && !((args[0] === '--from' && args.length === 2) || (args[0] === '--download-ocr' && args.length === 1))) throw new Error('Aufruf: --from /absoluter/Referenzpfad');
const source = args[1] && resolve(args[1]);
const model = models.models.find(m => m.key === 'gliner-2.5');
export const assets = [...model.files.map(f => ({ ...f, path: `models/${model.id}/${f.path}` })), ...ocr.files.map(f => ({ ...f, path: `ocr/lang/${f.language}.traineddata` }))];
async function matches(path, asset) {
  try { if ((await stat(path)).size !== asset.bytes) return false;
    const hash = createHash('sha256'); for await (const b of createReadStream(path)) hash.update(b);
    return hash.digest('hex') === asset.sha256;
  } catch { return false; }
}
for (const asset of assets) {
  const dest = resolve(root, 'public', asset.path);
  if (await matches(dest, asset)) { console.log(`Geprüft: ${asset.path}`); continue; }
  if (args[0]==='--download-ocr' && asset.path.startsWith('ocr/')) {await downloadFile(`https://raw.githubusercontent.com/${ocr.repository}/${ocr.revision}/${asset.path.split('/').at(-1)}`,dest,asset);continue;}
  if (!source) throw new Error(`Geprüftes Artefakt fehlt: ${asset.path}. Siehe README, Modellvorbereitung.`);
  const input = resolve(source, 'public', asset.path);
  await mkdir(dirname(dest), { recursive: true });
  const hash = createHash('sha256'); let bytes = 0;
  await pipeline(createReadStream(input), new Transform({ transform(chunk, _encoding, done) { bytes += chunk.length; hash.update(chunk); done(null, chunk); } }), createWriteStream(dest + '.partial'));
  if (bytes !== asset.bytes || hash.digest('hex') !== asset.sha256) throw new Error(`Integritätsfehler: ${asset.path}`);
  await rename(dest + '.partial', dest);
  console.log(`Übernommen und geprüft: ${asset.path}`);
}
for (const [from,to] of [['tesseract.js/dist/worker.min.js','worker.min.js'], ...['','simd-','relaxedsimd-'].map(v=>[`tesseract.js-core/tesseract-core-${v}lstm.wasm.js`,`core/tesseract-core-${v}lstm.wasm.js`])]) {
  const dest=to==='worker.min.js'?resolve(root,'public/app/ocr-worker.js'):resolve(root,'public/ocr',to); await mkdir(dirname(dest),{recursive:true}); await copyFile(require.resolve(from,{paths:[dirname(require.resolve('tesseract.js'))]}),dest);
}
await mkdir(resolve(root,'docs'),{recursive:true});
await import('node:fs/promises').then(fs=>fs.writeFile(resolve(root,'docs/model-artifacts.json'),JSON.stringify({model:model.id,revision:model.revision,assets},null,2)+'\n'));

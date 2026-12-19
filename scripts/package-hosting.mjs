// Nur den Produktionsbuild paketieren. Keine Quellarchive aus früheren Builds übernehmen.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { verified } from './download-artifact.mjs';

const target = 'release/site';
const step = 24 * 1024 * 1024;
const manifest = {};
const sources = JSON.parse(await readFile('release/source-manifest.json', 'utf8'));
if (!await verified('release/source.zip', sources)) throw Error('Quellarchiv fehlt oder ist verändert.');
const assets = JSON.parse(await readFile('docs/model-artifacts.json', 'utf8')).assets;
for (const file of assets) if (!await verified('dist/' + file.path, file)) throw Error(file.path);
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

async function publish(file, url) {
  const size = (await stat(file)).size;
  if (size <= step) {
    await mkdir(dirname(target + url), { recursive: true });
    await copyFile(file, target + url, constants.COPYFILE_FICLONE);
    return;
  }
  if (url !== '/source.zip' && !assets.some(f => '/' + f.path === url)) throw Error(url);
  const digest = createHash('sha256');
  const input = await open(file);
  const parts = [];
  try {
    for (let offset = 0; offset < size; offset += step) {
      const buf = Buffer.alloc(Math.min(step, size - offset));
      if ((await input.read(buf, 0, buf.length, offset)).bytesRead !== buf.length) throw Error(file);
      digest.update(buf);
      const key = '/_parts/' + createHash('sha256').update(buf).digest('hex') + '.bin';
      await mkdir(target + '/_parts', { recursive: true });
      await writeFile(target + key, buf);
      parts.push(key);
    }
  } finally { await input.close(); }
  manifest[url] = { parts, step, bytes: size, sha256: digest.digest('hex'),
    type: url.endsWith('.zip') ? 'application/zip' : 'application/octet-stream' };
}

async function walk(dir, base = '') {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
    if (entry.name === '.DS_Store') continue;
    const url = base + '/' + entry.name;
    if (entry.name.startsWith('.') || /^(?:\/source\.zip|\/app\/qa|\/_parts)|\.map$/.test(url))
      throw Error('Nicht freigegebener Buildpfad ' + url);
    if (entry.isDirectory()) await walk(dir + '/' + entry.name, url);
    else if (entry.isFile()) await publish(dir + '/' + entry.name, url);
    else throw Error('Keine reguläre Datei ' + url);
  }
}
await walk('dist');
await publish('release/source.zip', '/source.zip');
await writeFile('worker/artifacts.json', JSON.stringify(manifest, null, 2) + '\n');
console.log('Pakete für Static Assets:', Object.keys(manifest));

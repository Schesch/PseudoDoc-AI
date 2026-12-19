/** Nur beim Bau. Bereits geprüfte Bestände funktionieren vollständig offline. */
import { link, lstat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { models, sizes, revision } from './model.mjs';
import { downloadFile, verified } from '../../scripts/download-artifact.mjs';

const folder = fileURLToPath(new URL('../windows/.work/v42b/', import.meta.url));
await mkdir(folder, {recursive:true});
if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Modellrevision fehlt');
for (const [name,sha256] of Object.entries(models)) {
  const file = {path:name, bytes:sizes[name], sha256};
  const target = join(folder,name);
  const old = await lstat(target).catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (old) {
    if (!old.isFile() || !await verified(target,file)) throw Error('Abweichender Bestand bleibt unberührt: ' + name);
  } else {
    const temp = await mkdtemp(join(folder,'.fetch-'));
    try {
      const path = join(temp,name);
      await downloadFile('https://huggingface.co/Sesch/PseudoDoc-AI/resolve/' + revision + '/' + name, path, file);
      await link(path,target);
    } finally { await rm(temp,{recursive:true,force:true}); }
  }
  console.log('SHA-256 OK', name);
}

// Nur Entwicklung: die geprüften FP32-Quellen für den vorhandenen Konverter.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {downloadFile} from './download-artifact.mjs';
const spec=JSON.parse(await readFile(new URL('./gliner-browser-source.json',import.meta.url),'utf8'));
for(const f of spec.files){console.log(`Quelle: ${f.path}`);await downloadFile(`https://huggingface.co/${spec.id}/resolve/${spec.revision}/${f.path}`,resolve('.model-work/gliner-browser-source',f.path),f);}

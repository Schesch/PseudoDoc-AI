import {readFile,copyFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {verified} from './download-artifact.mjs';
const model=JSON.parse(await readFile('scripts/browser-models.json','utf8')).models.find(m=>m.key==='gliner-2.5');
const output=resolve('public/models',model.id);await mkdir(output,{recursive:true});
for(const file of model.files){const input=resolve('.model-work/gliner-browser',file.path);if(!await verified(input,file))throw Error(`Konvertierung stimmt nicht mit Releasepin überein: ${file.path}`);await copyFile(input,resolve(output,file.path));console.log(`Modell geprüft: ${file.path}`);}

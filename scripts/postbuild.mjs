import {readdir,readFile,writeFile,copyFile,mkdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../dist/',import.meta.url);
async function walk(url,prefix=''){let out=[];for(const e of await readdir(url,{withFileTypes:true})){const p=prefix+e.name;if(e.isDirectory())out.push(...await walk(new URL(e.name+'/',url),p+'/'));else out.push('/'+p);}return out;}
const files=await walk(root);
const shell=files.filter(p=>p.startsWith('/samples/')||p==='/app/index.html'||p==='/app/manifest.webmanifest'||p==='/brand/icon-192.png'||p==='/brand/icon-512.png'||p==='/favicon.ico'||p==='/app/ocr-worker.js'||p.startsWith('/app/assets/')||p.startsWith('/ocr/')&&p.endsWith('.js')||p.startsWith('/brand/')&&p.endsWith('.svg'));
const model=JSON.parse(await readFile(new URL('./browser-models.json',import.meta.url),'utf8')).models.find(m=>m.key==='gliner-2.5');
const allowed=[...model.files.map(f=>`/models/${model.id}/${f.path}`),...files.filter(p=>p.startsWith('/ocr/lang/')||p.endsWith('.wasm'))];
const resources=[...new Set([...shell,...allowed])];
const bytes=(await Promise.all(resources.map(async p=>(await stat(new URL('.'+p,root))).size))).reduce((a,b)=>a+b,0);
const sampleBytes=(await Promise.all(resources.filter(p=>!p.startsWith('/models/')).map(async p=>(await stat(new URL('.'+p,root))).size))).reduce((a,b)=>a+b,0);
const editor=new URL('app/index.html',root);
await writeFile(editor,(await readFile(editor,'utf8')).replace('<html ', '<html data-sample-mb="'+Math.round(sampleBytes/1e6)+'" data-setup-mb="'+Math.round(bytes/1e6)+'" '));
const content=await Promise.all(shell.map(async p=>[p,createHash('sha256').update(await readFile(new URL('.'+p,root))).digest('hex')]));
const revision=createHash('sha256').update(JSON.stringify({cachePolicy:2,content})).digest('hex').slice(0,16);
const sw=`/* Nur veröffentlichte Appressourcen. Dokumente werden nie zwischengespeichert. */
const SHELL=${JSON.stringify(shell)}, SETUP=${JSON.stringify(allowed)}, NAME='taclino-shell-${revision}';
/* Installation lädt nichts: ein Update darf während alter Dokument-Sitzungen keine Appressourcen abrufen. */
self.addEventListener('activate',e=>e.waitUntil((async()=>{const c=await caches.open(NAME);for(const p of SHELL){const r=await fetch(p,{cache:'reload'});if(!r.ok)throw Error('Shell');await c.put(p,new Response(await r.arrayBuffer(),{status:r.status,headers:r.headers}));if(!await c.match(p))throw Error('Cache unavailable');}/* Aktivierung wartet ohne skipWaiting auf geschlossene alte App-Tabs. */for(const n of await caches.keys())if(n.startsWith('taclino-shell-')&&n!==NAME)await caches.delete(n);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==self.location.origin){e.respondWith(Promise.resolve(Response.error()));return;}const p=u.pathname; e.respondWith((async()=>{if(e.request.method!=='GET')return Response.error();if(u.search==='?setup=1'&&SETUP.includes(p))return fetch(e.request);const target=p==='/app/'||p==='/app/index.html'?'/app/index.html':p;if(SHELL.includes(target))return (await (await caches.open(NAME)).match(target))||Response.error();if(SETUP.includes(p)){for(const n of ['pseudodoc-wasm-v1','transformers-cache','pseudodoc-ocr-v1']){const r=await(await caches.open(n)).match(p);if(r)return r;}}return Response.error();})());});
`;
await writeFile(new URL('app/sw.js',root),sw);
await mkdir(new URL('licenses/',root),{recursive:true});
await copyFile(new URL('../LICENSE',root),new URL('licenses/LICENSE',root));
const notices=await readFile(new URL('../licenses/THIRD-PARTY.txt',root),'utf8');await writeFile(new URL('licenses/THIRD-PARTY.txt',root),notices);
await writeFile(new URL('../docs/build-assets.json',root),JSON.stringify({revision,shell,setup:allowed},null,2)+'\n');
console.log(`Offline-Shell: ${shell.length} Dateien, Revision ${revision}`);

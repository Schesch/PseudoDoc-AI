import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, open } from 'node:fs/promises';
const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:4178';
const build = process.env.DIST_DIR ?? 'dist';
const pages = ['de','it','en'].flatMap(lang => ['','privacy/','provider/','licenses/','download/','docs/'].map(name => '/' + lang + '/' + name));
const artifacts = JSON.parse(await readFile('worker/artifacts.json','utf8'));
assert.ok(artifacts['/source.zip'] && Object.keys(artifacts).some(path => path.endsWith('encoder.onnx')));
for (const path of ['/app/?lang=de',...pages,'/licenses/THIRD-PARTY.txt','/app/sw.js','/robots.txt','/sitemap.xml','/unknown','/upload','/sha256/arbitrary']) {
  const r = await fetch(origin+path, path === '/upload' ? {method:'POST',body:'synthetic'} : {});
  assert.equal(r.status, path === '/upload' ? 405 : ['/unknown','/sha256/arbitrary'].includes(path) ? 404 : 200,path);
  assert.equal(r.headers.get('cross-origin-embedder-policy'),'require-corp');
  assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);
  if (path.startsWith('/app/')) assert.match(r.headers.get('x-robots-tag'),/noindex/);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (r.status === 200) assert.ok(bytes.equals(await readFile(build+path.split('?')[0]+(path.split('?')[0].endsWith('/')?'index.html':''))),path);
}
for (const [path,meta] of Object.entries(artifacts)) {
  const url = origin+path;
  const etag = '"'+meta.sha256+'"';
  const head = await fetch(url,{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(Number(head.headers.get('content-length')),meta.bytes);
  assert.equal(head.headers.get('etag'),etag);
  assert.equal((await fetch(url,{headers:{'If-None-Match':etag}})).status,304);
  assert.equal((await fetch(url,{headers:{Range:'bytes=999999999-'}})).status,416);
  assert.equal((await fetch(origin+meta.parts[0])).status,404);
  const local = await open(path === '/source.zip' ? 'release/source.zip' : build+path);
  for (const start of [0,meta.step-64,meta.bytes-128]) {
    const r = await fetch(url,{headers:{Range:'bytes='+start+'-'+(start+127)}});
    assert.equal(r.status,206, path+' @ '+start);
    const buf = Buffer.alloc(128);
    await local.read(buf,0,128,start);
    assert.ok(buf.equals(Buffer.from(await r.arrayBuffer())));
  }
  await local.close();
  const hash = createHash('sha256');
  const r = await fetch(url);
  assert.equal(r.status,200);
  let length = 0;
  for await (const bytes of r.body) { hash.update(bytes); length += bytes.length; }
  assert.equal(length,meta.bytes);
  assert.equal(hash.digest('hex'),meta.sha256);
  console.log(path, length, meta.sha256);
}
console.log('Header, Zugriff, Teilbereiche, Cache und vollständige Bytes geprüft', origin);

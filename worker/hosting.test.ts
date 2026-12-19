import { describe, expect, it, vi } from 'vitest';
import worker, { serveArtifact } from './index';

const ctx = { waitUntil: vi.fn() } as unknown as ExecutionContext;
const call = (path: string, method = 'GET', fetch = vi.fn(async () => new Response('shell'))) =>
  worker.fetch(new Request('https://pseudodoc.test' + path, { method }), { ASSETS: { fetch } } as unknown as Env, ctx);

describe('Auslieferung ohne Dokument-Backend', () => {
  it('weist Schreibmethoden und interne Pfade ohne Speicherzugriff zurück', async () => {
    const fetch = vi.fn();
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) expect((await call('/app/', method, fetch)).status).toBe(405);
    for (const path of ['/_parts/a.bin', '/sha256/unknown']) expect((await call(path, 'GET', fetch)).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('schützt Editor und trennt die öffentliche Website', async () => {
    const r = await call('/app/');
    expect(r.headers.get('Cross-Origin-Embedder-Policy')).toBe('require-corp');
    expect(r.headers.get('X-Robots-Tag')).toContain('noindex');
    expect(r.headers.get('Content-Security-Policy')).toContain("connect-src 'self'");
    expect((await call('/de/')).headers.has('X-Robots-Tag')).toBe(false);
    expect((await call('/')).headers.get('Location')).toBe('/de/');
  });
  it('prüft Teilbereiche, ETag und HEAD und sperrt fehlerhafte Fragmente', async () => {
    const asset = { parts: ['/_parts/a.bin', '/_parts/b.bin'], step: 4, bytes: 6, sha256: 'abc', type: 'application/zip' };
    const fetch = vi.fn(async () => new Response('ef', { headers: { 'Content-Length': '2' } }));
    const send = (headers: Record<string,string>, method = 'GET') =>
      serveArtifact(new Request('https://pseudodoc.test/source.zip', {headers, method}), {fetch} as unknown as Fetcher, asset, ctx);
    expect((await send({}, 'HEAD')).headers.get('Content-Length')).toBe('6');
    expect((await send({'If-None-Match':'"abc"'})).status).toBe(304);
    for (const Range of ['bytes=9-1', 'bytes=6-', 'bytes=-0', 'bytes=1-2,4-5', 'bytes=-'])
      expect((await send({ Range })).status).toBe(416);
    expect(fetch).not.toHaveBeenCalled();
    const tail = await send({Range:'bytes=-2'});
    expect(tail.status).toBe(206);
    expect(tail.headers.get('Content-Range')).toBe('bytes 4-5/6');
    expect(await tail.text()).toBe('ef');
    expect((await send({Range:'bytes=0-1'})).status).toBe(503);
    fetch.mockResolvedValueOnce(new Response('abcd'));
    expect(await (await send({Range:'bytes=1-2'})).text()).toBe('bc');
    fetch.mockResolvedValueOnce(new Response('abc'));
    expect((await send({Range:'bytes=1-2'})).status).toBe(503);
    fetch.mockResolvedValueOnce(new Response('bc', { status: 206, headers: {'Content-Length':'2','Content-Range':'bytes 1-2/4'} }));
    expect(await (await send({Range:'bytes=1-2'})).text()).toBe('bc');
  });
});

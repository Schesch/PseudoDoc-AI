import artifacts from './artifacts.json';

const security = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};
type Artifact = { parts: string[]; step: number; bytes: number; sha256: string; type: string };
const catalog = new Map<string, Artifact>(Object.entries(artifacts));

export async function serveArtifact(request: Request, assets: Fetcher, asset: Artifact, ctx: ExecutionContext) {
  const headers = new Headers(security);
  const etag = '"' + asset.sha256 + '"';
  headers.set('ETag', etag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Type', asset.type);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate, no-transform');
  if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  let start = 0, end = asset.bytes - 1, status = 200;
  const range = request.headers.get('Range');
  if (range && (!request.headers.has('If-Range') || request.headers.get('If-Range') === etag)) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    const invalid = () => {
      headers.set('Content-Range', 'bytes */' + asset.bytes);
      return new Response(null, { status: 416, headers });
    };
    if (!m || (!m[1] && !m[2])) return invalid();
    start = m[1] ? Number(m[1]) : Math.max(0, asset.bytes - Number(m[2]));
    if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return invalid();
    status = 206;
    headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + asset.bytes);
  }
  headers.set('Content-Length', String(end - start + 1));
  if (request.method === 'HEAD') return new Response(null, { status, headers });

  // Jeden Teil direkt durchreichen. So bleibt der Speicher auch bei 550 MB begrenzt.
  const first = Math.floor(start / asset.step), last = Math.floor(end / asset.step);
  const fetchPart = async (index: number) => {
    const key = asset.parts[index];
    if (!key) throw Error('Teil fehlt');
    const size = Math.min(asset.step, asset.bytes - index * asset.step);
    const a = index === first ? start % asset.step : 0;
    const b = index === last ? end % asset.step : size - 1;
    const partial = a !== 0 || b !== size - 1;
    const response = await assets.fetch(new URL(key, request.url), {
      headers: partial ? { Range: 'bytes=' + a + '-' + b } : {},
    });
    if (!response.body) throw Error('Teil fehlt');
    const length = response.headers.get('Content-Length');
    // Das lokale Assets-Binding kann Range ignorieren und ohne Längenangabe antworten.
    if (partial && response.status === 200) {
      if (length !== null && Number(length) !== size) throw Error('Ungültige Teillänge');
      const buf = await response.arrayBuffer();
      if (buf.byteLength !== size) throw Error('Unvollständiger Teil');
      return new Response(new Uint8Array(buf, a, b - a + 1)).body!;
    }
    if (response.status !== (partial ? 206 : 200) ||
        (length !== null && Number(length) !== b - a + 1) ||
        (partial && response.headers.get('Content-Range') !== 'bytes ' + a + '-' + b + '/' + size))
      throw Error('Ungültiger Teil');
    return response.body;
  };
  const initial = await fetchPart(first).catch(() => null);
  if (!initial) return new Response(null, { status: 503, headers: { ...security, 'Cache-Control': 'no-store' } });
  if (first === last) return new Response(initial, { status, headers });
  const stream = new FixedLengthStream(end - start + 1);
  ctx.waitUntil((async () => {
    try {
      await initial.pipeTo(stream.writable, { preventClose: true });
      for (let i = first + 1; i <= last; i++)
        await (await fetchPart(i)).pipeTo(stream.writable, { preventClose: i !== last });
    } catch (error) {
      await stream.writable.abort(error).catch(() => {});
    }
  })());
  return new Response(stream.readable, { status, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const headers = new Headers(security);
    if (!['GET', 'HEAD'].includes(request.method)) {
      headers.set('Allow', 'GET, HEAD');
      return new Response(null, { status: 405, headers });
    }
    if (url.hostname === 'www.pseudodoc.org' || (url.hostname === 'pseudodoc.org' && url.protocol === 'http:')) {
      headers.set('Location', 'https://pseudodoc.org' + url.pathname + url.search);
      return new Response(null, { status: 308, headers });
    }
    if (url.pathname === '/') {
      headers.set('Location', '/de/');
      return new Response(null, { status: 302, headers });
    }
    if (url.pathname.startsWith('/app/')) headers.set('X-Robots-Tag', 'noindex, nofollow');
    const asset = catalog.get(url.pathname);
    if (asset) return serveArtifact(request, env.ASSETS, asset, ctx);
    if (/^\/(?:_parts|sha256)\//.test(url.pathname)) return new Response(null, { status: 404, headers });
    const response = await env.ASSETS.fetch(request);
    const result = new Response(response.body, response);
    for (const [k,v] of headers) result.headers.set(k,v);
    result.headers.set('Cache-Control', url.pathname.startsWith('/app/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (url.pathname === '/licenses/LICENSE') result.headers.set('Content-Type', 'text/plain; charset=utf-8');
    if (url.pathname === '/app/manifest.webmanifest') result.headers.set('Content-Type', 'application/manifest+json');
    return result;
  }
} satisfies ExportedHandler<Env>;

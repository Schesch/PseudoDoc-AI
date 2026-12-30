import { brandIcon } from '../../scripts/brand-icon.mjs';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const base = fileURLToPath(new URL('.', import.meta.url)),
  require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('tsx/package.json'))('esbuild');
const read = (path) => readFile(join(base, path), 'utf8');
const platform = process.argv.includes('--macos') ? 'macos' : process.argv.includes('--windows') ? 'windows' : '';
const desktop = !!platform;
const mac = platform === 'macos';
const version = desktop ? JSON.parse(await read('../desktop/package.json')).version : '';
const data = desktop ? [] : JSON.parse(await read('src/samples.json')),
  record = desktop ? {} : JSON.parse(await read('src/prepared.json'));
for (const d of data.filter((x) => x.modelAnalysis !== false))
  for (const [i, p] of d.pages.entries())
    for (const m of ['gliner', 'bards']) {
      const bytes = p.lines.join('\n'),
        r = record[d.id]?.[m]?.[i];
      if (
        !r ||
        createHash('sha256').update(bytes).digest('hex') !== r.sha256 ||
        r.spans.some((h) => bytes.slice(h.start, h.end) !== h.text)
      )
        throw Error('Beispielstand passt nicht zur Modellanalyse.');
    }
const compiled = await esbuild.build({
  absWorkingDir: base,
  entryPoints: [desktop ? '../macos/src/main.tsx' : 'src/main.tsx'],
  write: false,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  legalComments: 'eof',
  loader: { '.svg': 'dataurl' },
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.PSEUDODOC_DESKTOP': JSON.stringify(desktop ? '1' : '0'),
    'process.env.PSEUDODOC_PLATFORM': JSON.stringify(platform),
    'process.env.PSEUDODOC_VERSION': JSON.stringify(version),
  },
  plugins: desktop ? [
    ...(platform === 'windows' ? [(await import('../windows/renderer.mjs')).windows] : []), {
    name: 'exclude-examples',
    setup(build) {
      build.onLoad({ filter: /[\\/](samples|prepared)\.json$/ }, ({ path }) =>
        ({ loader: 'json', contents: path.endsWith('samples.json') ? '[]' : '{}' }));
    },
  }] : [],
  external: ['node:*'],
});
let css = (await read('src/style.css')) + '\n' + (await read('src/desktop.css'));
if (desktop) css += '\n' + await read('../macos/src/mac.css');
if (platform === 'windows') css += '\n' + await read('../windows/windows.css');
for (const [id, f] of [
  ['__MONA__', 'mona-sans'],
  ['__HUBOT__', 'hubot-sans'],
]) {
  const font = await readFile(
    require.resolve('@fontsource-variable/' + f + '/files/' + f + '-latin-wght-normal.woff2'),
  );
  css = css.replace(id, 'data:font/woff2;base64,' + font.toString('base64'));
}
const icon =
  'data:image/svg+xml;base64,' +
  Buffer.from(brandIcon(await read('../../src/brand/pseudodoc-symbol.svg'))).toString('base64');
const csp =
  "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; worker-src 'self' blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const html =
  '<!doctype html>\n<html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
  csp +
  '"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="robots" content="noindex,nofollow"><title>PseudoDoc Desktop | V2</title><link rel="icon" href="' +
  icon +
  '"><style>' +
  css +
  '</style></head><body><div id="root"></div><script type="module">' +
  compiled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>\n';
if (desktop) {
  if ((!mac && /bardsai|"bards"|Finder-Aufträge|\bmacOS\b/.test(html)) || /Fiktive Beispielakte/.test(html)) throw Error('Unerwartete Inhalte im Desktop-Paket');
  const script = html.split('<script type="module">')[1].split('</script>')[0];
  const hash = createHash('sha256').update(script).digest('base64');
  await writeFile(join(base, '..', platform, '.work/index.html'), html
    .replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'sha256-" + hash + "'")
    .replace('PseudoDoc Desktop | V2', 'PseudoDoc Desktop'));
} else await writeFile(join(base, 'v2.html'), html);

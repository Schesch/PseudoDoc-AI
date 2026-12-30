import { build } from 'vite';
import { models, digest } from './model.mjs';
import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const read = path => readFile(join(root, path), 'utf8');
export async function buildDesktop(platform, bundle) {
  if (!['windows', 'macos'].includes(platform)) throw Error('Unbekannte Desktop-Plattform');
  const mac = platform === 'macos';
  const work = join(root, 'app', platform, '.work');
  const app = bundle ?? join(work, 'app');
  const ui = join(app, 'ui');
  const manifest = [];
  await mkdir(work, { recursive: true });
  async function resource(path, source, pin) {
    const target = join(ui, path);
    await mkdir(dirname(target), { recursive: true });
    const current = pin && await digest(target).catch(() => null);
    if (!pin || pin !== current) {
      // Ein APFS-Klon übernimmt lokale Finder-Attribute. Beim Kopieren in
      // das HFS+-Image würden diese die strikte Signaturprüfung verhindern.
      if (mac && pin) {
        execFileSync('/bin/cp', ['-X', source, target]);
      } else await copyFile(source, target, constants.COPYFILE_FICLONE);
    }
    const sha256 = current && pin === current ? current : await digest(target);
    if (pin && pin !== sha256) throw Error('Modellstand stimmt nicht: ' + path);
    manifest.push({ path, sha256, size: (await stat(target)).size });
  }

  await mkdir(ui, { recursive: true });
  execFileSync(process.execPath, ['app/pro/build.mjs', '--' + platform], { cwd: root, stdio: 'inherit' });
  await resource('index.html', join(work, 'index.html'));
  await build({
    configFile: false, publicDir: false, root,
    resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
    build: { modulePreload: false, outDir: join(work, 'runtime'), target: 'es2022', assetsInlineLimit: 0, emptyOutDir: true,
      rollupOptions: { input: join(root, 'app/macos/worker.ts') } },
    worker: { format: 'es' },
  });
  const assets = join(work, 'runtime/assets');
  const files = (await readdir(assets)).filter(file => !file.startsWith('index-'));
  const worker = files.find(file => /^worker-[\w-]+\.js$/.test(file));
  if (!worker) throw Error('Worker fehlt.');
  for (const name of files) await resource('assets/' + name, join(assets, name));
  await writeFile(join(work, 'worker.mjs'), (await read('app/pro/worker-guard.mjs')).replace('__MODEL_WORKER__', '/assets/' + worker));
  await resource('worker.mjs', join(work, 'worker.mjs'));
  for (const [file, pin] of Object.entries(models)) await resource('models/gliner/' + file, join(root, 'app/windows/.work/v42b', file), pin);
  for (const name of ['menu.cjs', 'host.cjs', 'store.cjs'])
    await copyFile(join(root, 'app', platform, name), join(app, name));
  const integration = mac ? 'install.cjs' : 'explorer.cjs';
  await copyFile(join(root, 'app', platform, integration), join(app, integration));
  for (const name of ['main.cjs', 'package.json']) await copyFile(join(here, name), join(app, name));
  await writeFile(join(app,'preload.cjs'), await read('app/desktop/preload.cjs') + '\n' + await read('app/macos/preload.cjs'));
  await copyFile(join(root, 'src/brand/tab-icon.png'), join(app, 'icon.png'));
  await writeFile(join(app, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('Desktop-Build:', platform, relative(root, app));
}

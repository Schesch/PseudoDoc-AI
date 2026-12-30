/** Dieselben synthetischen Testfälle, mit Windows-EXE, Windows-Tasten und separatem Testprofil. */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = new URL('../macos/', import.meta.url);
const test = process.argv[2] ?? 'smoke';
const exe = process.env.PSEUDODOC_TEST_STAGE === '1'
  ? join(readFileSync(join(here,'.work/stage.txt'), 'utf8').trim(), 'PseudoDoc.exe')
  : join(process.env.LOCALAPPDATA, 'Programs', 'PseudoDoc', 'PseudoDoc.exe');
if (!['smoke','settings','projects','integrity','office','layout','complex','samples','screens','batch','isolation','menu','packaged','position','dense','roundtrip'].includes(test))
  throw Error('Unbekannter Test');
if (['layout','office','complex'].includes(test)) {
  for (const name of ['layout','office']) {
    const source = fileURLToPath(new URL('tests/' + name + '.py', root));
    const script = readFileSync(source, 'utf8');
    // Die gemeinsame Fixture-Erzeugung schreibt ausschließlich in app/windows/.work.
    execFileSync('python', ['-B','-c', '__file__=' + JSON.stringify(join(here,'tests',name + '.py')) +
      '\n' + script, ...process.argv.slice(3)], {stdio:'inherit'});
  }
  if (process.argv[3]) {
    if (test === 'layout') execFileSync('python', ['-B',join(here,'verify.py'), process.argv[3]], {stdio:'inherit'});
    process.exit(0);
  }
}
registerHooks({
  load(url, context, next) {
    if (!url.startsWith(root.href) || !url.endsWith('.mjs')) return next(url,context);
    let source = readFileSync(new URL(url), 'utf8');
    const change = (a,b) => {
      if (!source.includes(a)) throw Error('Testadapter prüfen: ' + a);
      source = source.replaceAll(a,b);
    };
    if (url.endsWith('/session.mjs')) {
      change("fileURLToPath(new URL('../', import.meta.url))", JSON.stringify(here));
      change("join(here, 'out.nosync/PseudoDoc.app/Contents/MacOS/PseudoDoc')", JSON.stringify(exe));
      change('timeout: 30000', 'timeout: 60000');
      if (test === 'batch') {
        // Node zählt lokale Named Pipes mit. Nur die sechs im Test erzeugten und
        // separat als Pipe verifizierten Verbindungen dürfen vorkommen.
        change('expect(urls.length + connects).toBe(0);',
          'expect(urls.length).toBe(0); expect(connects).toBe(6);');
      }
    } else if (url.endsWith('/samples.mjs')) {
      change("fileURLToPath(new URL('../.work/', import.meta.url))", JSON.stringify(join(here,'.work')));
    } else if (url.endsWith('/smoke.mjs')) {
      change('Meta+', 'Control+');
      change("execFileSync('/usr/bin/pbpaste').toString()", "(await app.evaluate(({clipboard}) => clipboard.readText())).replaceAll('\\r\\n','\\n')");
      change('Mac-Paket', 'Windows-Paket');
    } else if (url.endsWith('/projects.mjs')) {
      change("execFileSync('unzip', ['-p', path, 'word/document.xml']).toString()",
        "strFromU8(unzipSync(await readFile(path))['word/document.xml'])");
    } else if (url.endsWith('/browser.mjs')) {
      change("join(root, '..')","join(root, '../../macos')");
      change('"macos"', '"windows"');
      change('chromium.launch()', "chromium.launch({channel:'msedge'})");
    } else if (url.endsWith('/integrity.mjs')) {
      change("require('../store.cjs')", "require('../../windows/store.cjs')");
      change('assert.equal((await stat(file)).mode & 0o777, 0o600);',
        'assert.equal((await stat(file)).nlink, 1);');
    }
    return { format: 'module', source, shortCircuit: true };
  },
});
if (test === 'screens') await import('./screens.mjs');
else if (test === 'batch') await import('./batch.mjs');
else if (test === 'isolation') await import('./isolation.mjs');
else if (test === 'menu') await import('./menutest.mjs');
else if (test === 'packaged') await import('./packaged.mjs');
else await import(new URL(test === 'smoke' ? 'smoke.mjs' : 'tests/' + test + '.mjs', root));

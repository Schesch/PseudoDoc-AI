/** Native Installation in einem eigenen, leeren Programme-Ordner. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, rm, symlink, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch } from './session.mjs';

const root = await mkdtemp(join(tmpdir(), 'pseudodoc-install-'));
const applications = join(root, 'Applications');
const copy = join(applications, 'PseudoDoc.app');
const conflict = join(root, 'conflict');
try {
  await mkdir(applications);
  await mkdir(conflict);
  const link = join(conflict, 'PseudoDoc.app');
  await symlink(join(root, 'missing'), link);
  const profile = await launch(null, async ({ app }) => {
    const install = (dir) => app.evaluate(({ app }, dir) => {
      const load = process.getBuiltinModule('node:module').createRequire(app.getAppPath() + '/main.cjs');
      return load('./services.node').install(dir);
    }, dir);
    assert.equal(await install('relative'), 'failed');
    assert.equal(await install(join(root, 'missing', 'Applications')), 'failed');
    assert.equal(await install(conflict), 'exists');
    assert((await lstat(link)).isSymbolicLink());
    assert.equal(await install(applications), 'installed');
    assert.equal(await install(applications), 'exists');
    assert.deepEqual(await readdir(applications), ['PseudoDoc.app']);
    assert.deepEqual(await readdir(conflict), ['PseudoDoc.app']);
    execFileSync('codesign', ['--verify', '--deep', '--strict', copy]);
    if (process.env.PSEUDODOC_CHECK_TICKET === '1') {
      execFileSync('xcrun', ['stapler', 'validate', copy]);
      execFileSync('spctl', ['--assess', '--type', 'execute', copy]);
    }
  });
  process.env.PSEUDODOC_TEST_APP = copy;
  const { launch: restart } = await import('./session.mjs?installed');
  await restart(profile, async ({ app }) => {
    assert(await app.evaluate(({ app }) => app.isInApplicationsFolder()));
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile);
  });
  console.log('Installation, Konflikte, Signatur und Start der Kopie geprüft');
} finally {
  await rm(root, { recursive: true, force: true });
}

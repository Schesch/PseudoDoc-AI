/** Übergabe über den registrierten AppKit-Dienst, ohne simulierte IPC-Aufträge. Nur manuell mit Test-Zwischenablage. */
import { launch, work, here } from './session.mjs';
import { dir } from './samples.mjs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile, execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile, symlink, chmod } from 'node:fs/promises';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { file } from '../../pro/tools/synthetic-pdf.mjs';
// Der systemweite Dienst darf nie an eine andere laufende Instanz gehen.
const current = execFileSync('ps', ['-axo', 'comm='], { encoding: 'utf8' });
assert(
  !current.split('\n').some((line) => line.endsWith('/MacOS/PseudoDoc')),
  'Vor dem Diensttest die andere PseudoDoc-Instanz beenden.',
);
const binary = join(work, 'invoke');
execFileSync('clang', ['-framework', 'AppKit', '-fobjc-arc', join(here, 'native/invoke.m'), '-o', binary]);
const checkBoard = join(work, 'check');
execFileSync('clang', ['-framework', 'AppKit', '-fobjc-arc', join(here, 'native/check.m'), '-o', checkBoard]);
const actions = [
  'Schnellverarbeitung',
  'Pseudonymisieren',
  'Schwärzen',
  'Für KI als Text kopieren',
  'In PseudoDoc bearbeiten',
];
const names = (await readdir(dir))
  .filter((n) => n.startsWith('Test '))
  .sort()
  .map((n) => join(dir, n));
assert.equal(names.length, 10);
const invoke = (index, paths) =>
  promisify(execFile)(binary, ['PseudoDoc – ' + actions[index], ...paths], { timeout: 32000 });
await launch(null, async ({ app, page, click, profile, snap, requests }) => {
  const out = join(profile, 'results');
  await mkdir(out);
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, out);
  console.log('clipboard', await app.evaluate(({ clipboard }) => typeof clipboard?.writeText));
  await click('Einstellungen');
  await click('Ändern …');
  await expect(page.locator('code').first()).toHaveText(out);
  await page.getByText('Beim Schließen in der Menüleiste aktiv bleiben', { exact: true }).click();
  await click('Start');
  await file(page, page.locator('.start-main'), [names[0]]);
  await page.locator('.mx-modes button').first().click();
  await expect(page.locator('.mx-title small')).toContainText('Lokal gespeichert');
  await page.evaluate(() => {
    window.jobs = [];
    window.mac.listen((kind, x) => {
      if (kind === 'job') window.jobs.push([x.action, x.inputs.length]);
    });
  });
  const footer = page.locator('footer button'),
    jobCount = () => page.evaluate(() => window.jobs.length);
  const run = async (i, paths, n = paths.length) => {
    const before = await jobCount(),
      start = Date.now();
    await invoke(i, paths);
    await expect.poll(jobCount, { timeout: 25000 }).toBe(before + 1);
    await expect(footer).toContainText(n + ' / ' + paths.length + ' verarbeitet', { timeout: 45000 });
    const list = await readdir(out);
    console.log(actions[i], n, '/', paths.length, Date.now() - start, 'ms', list.length, 'folders');
    if (i < 3 && n > 0) assert.equal((await readdir(join(out, list.sort().at(-1)))).length, n);
    if (i === 3 && n > 0) {
      await footer.click();
      await expect(page.locator('dialog')).toContainText('In die Zwischenablage kopiert');
      await page.keyboard.press('Escape');
      const text = execFileSync('/usr/bin/pbpaste').toString();
      assert.equal(text.match(/Dokument \d\d/g)?.length, n);
      assert.doesNotMatch(text, /Waldhain|Test \d|Lindenallee/);
    }
  };
  for (const i of [0, 1, 2, 3]) {
    await run(i, [names[0]]);
    if (i === 1) await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await run(i, names);
    if (i === 1) {
      assert(!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())));
      await page.evaluate(() => window.mac.call('show'));
      const folder = join(out, 'PseudoDoc_004');
      const p = execFileSync('pdftotext', [join(folder, 'Test 0_pseudodoc_redacted.pdf'), '-']).toString();
      const w = strFromU8(
        unzipSync(await readFile(join(folder, 'Test 1_pseudodoc_redacted.docx')))['word/document.xml'],
      );
      assert.match(p, /Person A/);
      assert.match(w, /Person A/);
      assert.doesNotMatch(p + w, /Waldhain/);
      await footer.click();
      await click('Dateien kopieren');
      await expect(page.locator('dialog')).toContainText('In die Zwischenablage kopiert');
      const check = Number(execFileSync(checkBoard));
      assert.equal(check, 10);
      console.log('public.file-url', check);
      await page.keyboard.press('Escape');
    }
  }
  assert.equal(await page.locator('.mx-title h2').innerText(), 'Test 0.pdf');
  await expect(page.locator('.mx-counts button').first()).toContainText('1');
  await page.locator('[title^="Rückgängig"]').click();
  const files = async () => (await readdir(out)).length;
  const template = join(work, 'Vorlage.dotx');
  await run(2, [template, join(work, 'Paket.xml')]);
  const converted = join(out, (await readdir(out)).sort().at(-1));
  assert.deepEqual((await readdir(converted)).sort(), [
    'Paket_pseudodoc_redacted.docx',
    'Vorlage_pseudodoc_redacted.docx',
  ]);
  const count = await files();
  await Promise.all([invoke(0, names), invoke(2, [names[0]])]);
  await expect.poll(files, { timeout: 45000 }).toBe(count + 2);
  const bad = join(profile, 'Defekt & Test.docx'),
    link = join(profile, 'Link.pdf'),
    big = join(profile, 'Groß.pdf'),
    denied = join(profile, 'Privat.pdf');
  await writeFile(bad, 'bad');
  await symlink(names[0], link);
  await writeFile(big, Buffer.alloc(10000001));
  await writeFile(denied, 'Test');
  await chmod(denied, 0);
  await run(0, [bad, link, big, denied, names[1]], 1);
  await footer.click();
  await snap('partial');
  await page.keyboard.press('Escape');
  const beforeOversize = await files();
  const limitFiles = [];
  for (let i = 0; i < 4; i++) {
    const path = join(profile, 'Limit ' + i + '.pdf');
    await writeFile(path, Buffer.alloc(10_000_000));
    limitFiles.push(path);
  }
  await run(0, [...limitFiles, names[0]], 0);
  await expect(page.locator('dialog')).toContainText('40 MB');
  await page.keyboard.press('Escape');
  assert.equal(await files(), beforeOversize);
  await run(0, [...names, ...names, names[0]], 0);
  await page.keyboard.press('Escape');
  await click('Start');
  await click('Einstellungen');
  await page.locator('label').filter({ hasText: 'Vor dem Speichern Ergebnis zeigen' }).locator('input').check();
  const size = await files();
  const canceled = invoke(0, [names[0]]);
  await page.locator('dialog .mx-paper img').waitFor();
  await page.locator('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  await canceled;
  await expect(footer).toContainText('Abgebrochen');
  assert.equal(await files(), size);
  await page.locator('label').filter({ hasText: 'Vor dem Speichern Ergebnis zeigen' }).locator('input').uncheck();
  await run(4, [names[1]]);
  await snap('word');
  await run(4, names);
  await page.locator('.mx-head [title=Zurück]').click();
  await snap('finder-project');
  await run(1, names);
  await footer.click();
  await click('Dateien kopieren');
  await expect(page.locator('dialog')).toContainText('In die Zwischenablage kopiert');
  assert.equal(Number(execFileSync(checkBoard)), 10);
  console.log('Kopie für Finder', join(out, (await readdir(out)).sort().at(-1)));
  console.log('jobs', await page.evaluate(() => window.jobs));
  assert.deepEqual(requests, []);
});

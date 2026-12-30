import { launch } from './session.mjs';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
await launch(null, async ({ app, page, click, snap, requests, profile }) => {
  await app.evaluate(({ shell }) => {
    globalThis.homepages = [];
    shell.openExternal = async (url) => {
      globalThis.homepages.push(url);
    };
  });
  await expect(page.locator('footer')).not.toContainText('Nur für Testdokumente');
  await click('Bibliotheken');
  const term = page.getByPlaceholder('Wert');
  await expect(term).toHaveValue('Alperia');
  await click('Hinzufügen');
  await expect(page.locator('.mx-terms select').first()).toHaveValue('org');
  await snap('library-default');
  await click('Einstellungen');
  await snap('settings');
  if (process.platform === 'darwin') {
    const categories = page.locator('.mx-settings select').first();
    await expect(categories.locator('option')).toHaveCount(2);
    await categories.selectOption('custom');
    await expect(page.locator('.rule-line').first()).toBeVisible();
    await snap('settings-custom');
    await categories.selectOption('linked');
  }
  const rows = page.locator('.mx-setting');
  const delta = await rows.evaluateAll((items) =>
    items.map((row) => {
      const box = row.querySelector('input').getBoundingClientRect();
      const span = row.querySelector('span');
      const line = parseFloat(getComputedStyle(span).lineHeight);
      return box.y + box.height / 2 - span.getBoundingClientRect().y - line / 2;
    }),
  );
  console.log('Abstand der Mittelpunkte in Pixeln', delta);
  assert.ok(delta.length >= 6 && delta.every((d) => Math.abs(d) <= 1));
  await page.locator('.mx-setting').filter({ hasText: 'Als eigenes Projekt' }).scrollIntoViewIfNeeded();
  await snap('settings-more');
  await click('Erkennung');
  await snap('detection');
  const links = page.locator('a.mx-author');
  await expect(links).toHaveCount(4);
  await expect(page.locator('body')).toContainText('GLiNER2.5 Multi');
  await expect(page.locator('body')).not.toContainText('v4.2');
  for (const a of await links.all()) {
    await expect(a).toHaveAttribute('href', 'https://alexlaimer.com/');
    await a.click();
  }
  await expect
    .poll(() => app.evaluate(() => globalThis.homepages))
    .toEqual(Array(4).fill('https://alexlaimer.com/'));
  assert.deepEqual(requests, []);
  if (process.platform !== 'darwin') return;
  await click('Einstellungen');
  const project = join(profile, 'LocalWorkspace/workspace.pdlocal');
  assert((await stat(project)).size > 32);
  // Nur im frisch angelegten Testprofil. Kein Verschieben der App und kein System-Autostart.
  await app.evaluate(({ app, dialog, shell }, profile) => {
    if (app.getPath('userData') !== profile) throw Error('Profil');
    const quit = app.quit.bind(app);
    globalThis.uninstall = { dialogs: [], trash: [], quit: false };
    globalThis.restore = () => {
      app.quit = quit;
    };
    app.getLoginItemSettings = () => ({ openAtLogin: false });
    app.setLoginItemSettings = () => {
      throw Error('Autostart');
    };
    dialog.showMessageBoxSync = (_, options) => {
      globalThis.uninstall.dialogs.push(options);
      return globalThis.uninstall.dialogs.length === 2 ? 1 : 0;
    };
    shell.trashItem = async (target) => {
      globalThis.uninstall.trash.push(target);
    };
    app.quit = () => {
      globalThis.uninstall.quit = true;
    };
  }, profile);
  try {
    const state = () => app.evaluate(() => globalThis.uninstall);
    await click('PseudoDoc deinstallieren …');
    await expect.poll(async () => (await state()).dialogs.length).toBe(1);
    const {
      dialogs: [warning],
      trash,
    } = await state();
    assert.equal(warning.cancelId, 0);
    assert.equal(warning.defaultId, 0);
    assert.match(warning.detail, /Originalkopien.*endgültig gelöscht.*Externe Originale/);
    assert.deepEqual(trash, []);
    assert((await stat(project)).size > 32);
    await click('PseudoDoc deinstallieren …');
    await expect.poll(async () => (await state()).quit).toBe(true);
    // macOS löst den temporären Pfad unter /var über /private/var auf.
    assert.deepEqual((await state()).trash, [await realpath(join(app.process().spawnfile, '../../..'))]);
    await assert.rejects(stat(project), { code: 'ENOENT' });
    console.log('Mac-Deinstallation im Testprofil, Abbrechen und Löschen geprüft, Papierkorb simuliert');
  } finally {
    await app.evaluate(() => globalThis.restore());
  }
});

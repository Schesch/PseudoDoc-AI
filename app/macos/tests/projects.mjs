import { launch } from './session.mjs';
import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate';
import { file } from '../../pro/tools/synthetic-pdf.mjs';
import { dir, pdf } from './samples.mjs';
import { require } from 'tsx/cjs/api';
import { createHash } from 'node:crypto';
async function oldPackage() {
  const { projectRecord, seal } = require('../../pro/src/vault.ts', import.meta.url);
  const { emptyProject } = require('../../pro/src/recognition.ts', import.meta.url);
  const old = emptyProject('Frühere Kopie', '', 'south');
  old.models = ['gliner', 'bards'];
  old.docs = [
    {
      id: 'one',
      name: 'Alt.pdf',
      hash: createHash('sha256').update(pdf).digest('hex'),
      format: 'PDF',
      language: 'de',
      choices: { '0/0/13/person': 'alias' },
      manual: {},
    },
  ];
  return {
    name: 'Alt.pdpro',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await seal(projectRecord(old), password)),
  };
}
const password = 'synthetic-example-82';
const bytes = async (path) =>
  await expect.poll(async () => (await stat(path).catch(() => ({ size: 0 }))).size).toBeGreaterThan(32);
const profile = await launch(null, async ({ app, page, snap, click, button, profile, saveAs }) => {
  const popup = page.locator('dialog'),
    submit = async () => popup.locator('button[type=submit]').click();
  await click('Neues Projekt');
  await popup.locator('input').fill('Synthetische Akte');
  await snap('new');
  await submit();
  await file(page, button('Dokumente hinzufügen').first(), [join(dir, 'Test 0.pdf'), join(dir, 'Test 1.docx')]);
  await expect(page.locator('.mx-row')).toHaveCount(2);
  await snap('project');
  await page.locator('.mx-file').filter({ hasText: 'Test 1' }).click();
  await page.locator('.mx-modes button').first().click();
  await snap('word-edit');
  await click('Ergebnis');
  await expect(page.locator('.mx-word')).toContainText('Person A');
  await snap('word-result');
  await click('Exportieren');
  await expect(popup.locator('.mx-word')).toContainText('Person A');
  await snap('word-export');
  const path = join(profile, 'edited.docx');
  await saveAs(path);
  await click('Datei speichern');
  await bytes(path);
  const result = execFileSync('unzip', ['-p', path, 'word/document.xml']).toString();
  assert.doesNotMatch(result, /Waldhain/);
  assert.match(result, /Person A/);
  await page.locator('.mx-head button').first().click();
  for (const kind of ['all', 'single']) {
    const path = join(profile, kind + '.pdpro');
    await saveAs(path);
    if (kind === 'all') await click('Zur Weiterbearbeitung exportieren');
    else await page.locator('.mx-row').filter({ hasText: 'Test 1' }).locator('[title^=Zur]').click();
    await popup.locator('input').fill(password);
    await snap('archive');
    await submit();
    await bytes(path);
    await expect(popup).toHaveCount(0);
    assert(!String(await readFile(path)).includes('Waldhain'));
  }
  await click('Projekte');
  await snap('projects');
  await click('Umbenennen');
  await popup.locator('input').fill('Akte 2');
  await submit();
  await click('Bibliotheken');
  for (const ext of ['xlsx', 'csv']) {
    const path = join(profile, 'Template.' + ext),
      label = ext === 'csv' ? 'CSV' : 'Excel (.xlsx)';
    await saveAs(path);
    await click('Vorlage herunterladen');
    await click(label);
    await bytes(path);
    const target = join(profile, 'Edited.' + ext),
      replace = (s) => s.replace('Alva Fichtenau', ext === 'csv' ? 'Nora Waldhain' : 'Alva Ährenfeld');
    if (ext === 'csv') await writeFile(target, replace(await readFile(path, 'utf8')));
    else {
      const x = unzipSync(await readFile(path)),
        k = 'xl/worksheets/sheet1.xml';
      x[k] = strToU8(replace(strFromU8(x[k])));
      await writeFile(target, zipSync(x));
    }
    await file(page, button('Importieren'), [target]);
    await expect(popup.locator('.mx-scroll')).toBeVisible();
    await snap('import-' + ext);
    await popup.locator('.primary').click();
    await snap('edited-' + ext);
    const copy = join(profile, 'Export.' + ext);
    await saveAs(copy);
    await click('Exportieren');
    await click(label);
    await bytes(copy);
  }
  await click('Start');
  await snap('history');
  for (const [lang, add] of [
    ['it', 'Aggiungi documenti'],
    ['en', 'Add documents'],
  ]) {
    await page.locator('.mx-bar select').selectOption(lang);
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('new').click());
    await popup.locator('input').fill('Test ' + lang);
    await submit();
    await file(page, button(add).first(), [join(dir, 'Test 0.pdf')]);
    await page.locator('.mx-modes button').first().click();
    await page.locator('.mx-head button').first().click();
    await expect(page.locator('.mx-row')).toHaveCount(1);
    await snap('project-' + lang);
    await page.locator('.mx-bar select').selectOption('de');
    await click('Start');
  }
  await expect(page.locator('.mx-row')).toHaveCount(4);
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('settings').click());
  await expect(page.locator('h1')).toHaveText('Einstellungen');
});
await launch(null, async ({ page, button, click, snap, requests }) => {
  const popup = page.locator('dialog'),
    submit = async () => popup.locator('button[type=submit]').click();
  for (const kind of ['wrong', 'bad', 'single', 'all', 'all']) {
    const raw = await readFile(join(profile, (kind === 'single' ? 'single' : 'all') + '.pdpro'));
    if (kind === 'bad') raw[raw.length - 2] ^= 1;
    await file(page, button('Projekt importieren'), [
      { name: 'Kopie.pdpro', mimeType: 'application/octet-stream', buffer: raw },
    ]);
    await popup.locator('input').fill(kind === 'wrong' ? password + 'x' : password);
    await submit();
    if (['wrong', 'bad'].includes(kind)) {
      await expect(popup.locator('[role=alert]')).toBeVisible();
      await page.keyboard.press('Escape');
      continue;
    }
    await expect(page.locator('.mx-row')).toHaveCount(kind === 'single' ? 1 : 2, { timeout: 20000 });
    if (kind === 'single') {
      await page.locator('.mx-file').click();
      await expect(page.locator('.mx-counts button').first()).toContainText('1');
    }
    await click('Start');
  }
  await expect(page.locator('.mx-folder')).toHaveCount(3);
  await expect(page.locator('.mx-folder')).toContainText([
    'Synthetische Akte (2)',
    'Synthetische Akte',
    'Test 1.docx',
  ]);
  await page.locator('.mx-row [title^=Aus]').first().click();
  await snap('delete');
  await submit();
  await popup.locator('button[type=submit]').dispatchEvent('click', { detail: 2 });
  await expect(popup).toContainText('Endgültig löschen?');
  await snap('confirm-delete');
  await page.keyboard.press('Escape');
  await expect(page.locator('.mx-row')).toHaveCount(5);
  await page.locator('.mx-row [title^=Aus]').first().click();
  await submit();
  await expect(popup).toContainText('Endgültig löschen?');
  await submit();
  await expect(page.locator('.mx-row')).toHaveCount(4);
  await click('Projekte');
  await page.locator('article [title^=Aus]').first().click();
  await submit();
  await expect(popup).toContainText('Endgültig löschen?');
  await submit();
  await expect(page.locator('article')).toHaveCount(2);
  await click('Start');
  await file(page, button('Projekt importieren'), [await oldPackage()]);
  await popup.locator('input').fill(password);
  await submit();
  await expect(popup).toContainText('Ältere Kopie ohne Originale');
  await snap('legacy');
  await file(page, popup.locator('button[type=submit]'), [join(dir, 'Test 1.docx')]);
  await expect(popup.locator('[role=alert]')).toBeVisible();
  await file(page, popup.locator('button[type=submit]'), [join(dir, 'Test 0.pdf')]);
  await expect(page.locator('.mx-row')).toHaveCount(1, { timeout: 30000 });
  await page.locator('.mx-file').click();
  await click('Für KI vorbereiten');
  await expect(page.locator('.ai-preview')).toContainText('[Person A]');
  await expect(page.locator('.ai-preview')).not.toContainText('Waldhain');
  console.log('Frühere Projektkopie mit erneut zugeordnetem Original und expliziter Entscheidung geprüft.');
  assert.deepEqual(requests, []);
});
await launch(profile, async ({ page, click }) => {
  await expect(page.locator('.mx-row')).toHaveCount(4);
  await expect(page.locator('.mx-folder')).toHaveCount(3);
  await page.locator('.mx-folder').filter({ hasText: 'Test en' }).click();
  await page.locator('.mx-row [title^=Aus]').first().click();
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('dialog')).toContainText('Endgültig löschen?');
  await expect(page.locator('dialog button[type=button].secondary')).toBeFocused();
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('.mx-row')).toHaveCount(0);
  await click('Start');
  await expect(page.locator('.mx-row')).toHaveCount(3);
  await click('Einstellungen');
  await click('Alle lokalen Daten löschen');
  await page.locator('dialog button[type=submit]').click();
  await page.keyboard.press('Escape');
  await click('Start');
  await expect(page.locator('.mx-row')).toHaveCount(3);
  await click('Einstellungen');
  await click('Alle lokalen Daten löschen');
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('dialog')).toContainText('Endgültig löschen?');
  await expect(page.locator('dialog button[type=button].secondary')).toBeFocused();
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('.mx-row')).toHaveCount(0);
  await expect(page.locator('.mx-bar')).toContainText('Lokal gespeichert');
});
await launch(profile, async ({ page }) => {
  await expect(page.locator('.mx-row')).toHaveCount(0);
  await expect(page.locator('.mx-folder')).toHaveCount(0);
  await bytes(join(profile, 'edited.docx'));
  console.log('Projekte, Archive, Bibliotheken, Löschen und Neustart geprüft.');
});

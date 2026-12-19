/** Pakettest. Die Kopieraktion ersetzt die Systemzwischenablage durch einen synthetischen Testtext. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { file } from '../pro/tools/synthetic-pdf.mjs';
import { launch } from './tests/session.mjs';
import { pdf as input } from './tests/samples.mjs';
const profile = await launch(null, async ({ app, page, profile, snap, click, requests, saveAs }) => {
  assert(await app.evaluate(({ app }) => app.isPackaged));
  await expect(page.locator('body')).not.toContainText('Beispielakte');
  for (const [lang, label] of [
    ['it', 'Apri documento …'],
    ['en', 'Open document…'],
    ['de', 'Dokument öffnen …'],
  ]) {
    await page.locator('.mx-bar select').selectOption(lang);
    await expect
      .poll(() => app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('open')?.label))
      .toBe(label);
    await snap('home-' + lang);
  }
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('new').click());
  await expect(page.locator('dialog input')).toBeVisible();
  await page.keyboard.press('Escape');
  await file(page, page.locator('.start-main'), [
    { name: 'Anfrage?.pdf', mimeType: 'application/pdf', buffer: input },
  ]);
  await page.locator('.mx-paper img').waitFor();
  await snap('editor');
  await page.locator('.mx-modes button').first().click();
  await page.locator('.mx-modes').nth(2).locator('button').last().click();
  await page.keyboard.press('Meta+f');
  const search = page.getByPlaceholder('Text suchen');
  await search.fill('Akzentfeld');
  await click('Alle');
  await snap('pop');
  await page.locator('.mx-pop button').filter({ hasText: 'Schwärzen' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.mx-counts strong')).toHaveText(['1', '3', '1']);
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.mx-counts strong')).toHaveText(['1', '1', '1']);
  await page.keyboard.press('Meta+Shift+z');
  await expect(page.locator('.mx-counts strong')).toHaveText(['1', '3', '1']);
  // Die echte Prüfsumme verzögern, im laufenden Aufbau die Auswahl ändern.
  await page.evaluate(() => {
    const subtle = crypto.subtle,
      digest = subtle.digest.bind(subtle);
    subtle.digest = (...args) => {
      delete subtle.digest;
      return new Promise((resolve) => {
        window.finishPreview = () => resolve(digest(...args));
      });
    };
  });
  await click('Ergebnis');
  await page.waitForFunction(() => typeof window.finishPreview === 'function');
  await expect(page.locator('.mx-sheets.waiting')).toHaveCount(1);
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.mx-counts strong')).toHaveText(['1', '1', '1']);
  await page.evaluate(() => window.finishPreview());
  await expect(page.locator('.mx-sheets:not(.waiting) img')).toBeVisible();
  await click('Für KI vorbereiten');
  await expect(page.locator('.ai-preview')).toContainText('Akzentfeld Akzentfeld');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+Shift+z');
  await expect(page.locator('.mx-counts strong')).toHaveText(['1', '3', '1']);
  console.log('Änderung während laufender Vorschauerzeugung berücksichtigt');
  await click('Bereich schwärzen');
  const pos = await page.locator('.mx-paper').boundingBox();
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(pos.x + x, pos.y + y);
    await page.mouse.down();
    await page.mouse.move(pos.x + x + dx, pos.y + y + dy, { steps: 8 });
    await page.mouse.up();
  };
  await drag(36, 80, 74, 60);
  await expect(page.locator('.mx-area')).toHaveCount(1);
  const area = page.locator('.mx-area'),
    before = await area.boundingBox();
  await drag(65, 102, 7, 9);
  const moved = await area.boundingBox();
  assert(moved.x > before.x && moved.y > before.y);
  const grip = await area.locator('i').boundingBox();
  await drag(grip.x + grip.width / 2 - pos.x, grip.y + grip.height / 2 - pos.y, 15, 12);
  const resized = await area.boundingBox();
  assert(resized.width > moved.width && resized.height > moved.height);
  await snap('area');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.mx-area')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 710));
  await page.locator('[title=Verkleinern]').click();
  const zoom = await page.locator('.mx-zoom').innerText();
  const coords = () => page.locator('.mx-sheets').evaluate((el) => [el.scrollLeft, el.scrollTop]);
  await page.locator('.mx-sheets').evaluate((el) => el.scrollTo(45, 28));
  const scroll = await coords();
  for (const v of ['Original', 'Ergebnis', 'Bearbeiten']) {
    await click(v);
    await page.locator('.mx-sheets:not(.waiting) img').waitFor();
    await expect(page.locator('.mx-zoom')).toHaveText(zoom);
    await snap('small-' + v);
    assert.deepEqual(await coords(), scroll);
  }
  await click('Für KI vorbereiten');
  const text = await page.locator('.ai-preview').textContent();
  assert.match(text, /Lieferung/);
  assert.match(text, /Person A/);
  assert.match(text, /Bozen/);
  assert.doesNotMatch(text, /Waldhain|Lindenallee|Akzentfeld/);
  await snap('ai');
  await click('Text kopieren');
  await expect(page.locator('dialog')).toContainText('Kopiert');
  assert.equal(execFileSync('/usr/bin/pbpaste').toString(), text);
  const txt = join(profile, 'preview.txt');
  await saveAs(txt);
  await click('Als TXT speichern');
  await expect.poll(() => readFile(txt, 'utf8').catch(() => null)).toBe(text);
  await page.keyboard.press('Escape');
  const pdf = join(profile, 'Anfrage__pseudodoc_redacted.pdf');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async (_, options) => ({
      canceled: options.defaultPath !== 'Anfrage__pseudodoc_redacted.pdf',
      filePath,
    });
  }, pdf);
  await click('Exportieren');
  await page.locator('dialog .mx-paper img').waitFor();
  await snap('export');
  // Der native Speicherdialog bleibt bis zur Freigabe offen.
  await app.evaluate(({ dialog }) => {
    const choose = dialog.showSaveDialog;
    dialog.showSaveDialog = (...args) =>
      new Promise((resolve) => {
        dialog.showSaveDialog = choose;
        dialog.release = () => resolve(choose(...args));
      });
  });
  await click('Datei speichern');
  await expect.poll(() => app.evaluate(({ dialog }) => typeof dialog.release)).toBe('function');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(1);
  await app.evaluate(({ dialog }) => dialog.release());
  await expect(page.locator('dialog')).toHaveCount(0);
  const output = execFileSync('pdftotext', [pdf, '-'], { encoding: 'utf8' });
  assert.match(output, /Lieferung/);
  assert.match(output, /Person A/);
  assert.match(output, /Bozen/);
  assert.doesNotMatch(output, /Waldhain|Lindenallee|Akzentfeld/);

  await expect(page.locator('.mx-head')).toContainText('Lokal gespeichert', { timeout: 15000 });
  const original = await readFile(pdf);
  const save = () =>
    page.evaluate(() => window.pseudodoc.save('Anfrage__pseudodoc_redacted.pdf', new Uint8Array([0])));
  assert.equal(await save(), 'failed');
  assert.deepEqual(await readFile(pdf), original);

  // Im Testprozess einen fehlgeschlagenen Schreibabschluss nachstellen.
  const partial = join(profile, 'partial.pdf');
  await app.evaluate(
    async ({ app, dialog }, [existing, filePath]) => {
      const handle = await process.getBuiltinModule('fs/promises').open(existing, 'r');
      const proto = Object.getPrototypeOf(handle);
      await handle.close();
      const sync = proto.sync;
      proto.sync = async function () {
        proto.sync = sync;
        dialog.syncFailed = true;
        app.quit();
        await new Promise((r) => setTimeout(r, 140));
        throw new Error('ENOSPC');
      };
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    },
    [pdf, partial],
  );
  assert.equal(await save(), 'failed');
  assert(await app.evaluate(({ dialog }) => dialog.syncFailed));
  await assert.rejects(stat(partial), { code: 'ENOENT' });
  await page.locator('.mx-head button').first().click();
  await expect(page.locator('.mx-bar')).toContainText('Lokal gespeichert');
  await app.evaluate(async ({ app }, existing) => {
    const h = await process.getBuiltinModule('fs/promises').open(existing, 'r'),
      proto = Object.getPrototypeOf(h);
    await h.close();
    const sync = proto.sync;
    proto.sync = async function () {
      proto.sync = sync;
      app.quit();
      await new Promise((r) => setTimeout(r, 140));
      throw Error('ENOSPC');
    };
  }, pdf);
  await page.locator('.mx-options button').nth(1).click();
  await expect(page.locator('.mx-bar .danger')).toContainText('Nicht gespeichert');
  await page.locator('.mx-bar .danger').click();
  await expect(page.locator('.mx-bar')).toContainText('Lokal gespeichert');
  console.log(
    'Beenden bei spätem Schreibfehler im Export und in der Ablage abgefangen, erneutes Speichern erfolgreich',
  );
  assert.deepEqual(requests, []);
});
await launch(
  profile,
  async ({ page, click, snap }) => {
    await page.locator('.mx-file').click();
    await expect(page.locator('.mx-counts strong')).toHaveText(['1', '3', '1']);
    await click('Für KI vorbereiten');
    assert.equal(
      await page.locator('.ai-preview').textContent(),
      await readFile(join(profile, 'preview.txt'), 'utf8'),
    );
    console.log(
      'Mac-Paket, Menüsprachen, Änderungen, Undo/Redo, KI-Vorschau, Zwischenablage, TXT, PDF, Namenskonflikt, Schreibfehler und Neustart geprüft.',
    );

    await page.keyboard.press('Escape');
    await click('Start');
    const worker = page.workers().find((w) => w.url().endsWith('/worker.mjs'));
    await worker.evaluate(() => {
      self.onmessage = ({ data }) => self.postMessage({ id: data.id, error: 'model' });
    });
    await file(page, page.locator('.start-main'), [
      { name: 'Ausfall.pdf', mimeType: 'application/pdf', buffer: input },
    ]);
    await expect(page.locator('dialog')).toContainText('Erkennung nicht verfügbar');
    await expect(page.locator('.mx-row')).toHaveCount(1);
    await snap('worker-fault');
    await page.keyboard.press('Escape');
    await file(page, page.locator('.start-main'), [
      { name: 'NeuerVersuch.pdf', mimeType: 'application/pdf', buffer: input },
    ]);
    await expect(page.locator('dialog')).toContainText('Erkennung nicht verfügbar');
    await expect(page.locator('.mx-row')).toHaveCount(1);
    console.log('Simulierter Workerfehler und Folgedatei ohne Rückfall auf reine Regeln');
  },
  { workerFailure: true },
);

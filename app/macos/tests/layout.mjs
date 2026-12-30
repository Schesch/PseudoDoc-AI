import { launch, work, here } from './session.mjs';
import { expect } from '@playwright/test';
import { file } from '../../pro/tools/synthetic-pdf.mjs';
import { join } from 'node:path';
import { readFile, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const path = await mkdtemp(join(work, 'layout-'));
console.log(path);
const hash = async (p) =>
  createHash('sha256')
    .update(await readFile(p))
    .digest('hex');
const failures = [];
await launch(null, async ({ page, click, saveAs, snap, requests }) => {
  const popup = page.locator('dialog');
  const drag = async (rect, x, y, w, h) => {
    await page.mouse.move(rect.x + x, rect.y + y);
    await page.mouse.down();
    await page.mouse.move(rect.x + x + w, rect.y + y + h, { steps: 10 });
    await page.mouse.up();
  };
  const business = join(here, '../../fixtures/business');
  for (const [kind, input] of [
    ['letter', join(business, 'letter.docx')],
    ['report', join(work, 'Bericht.pdf')],
    ...['Spalten', 'Kopf', 'Schrift'].map((n) => [n, join(work, n + '.pdf')]),
    ...['Vertrag', 'Tabelle', 'Abschnitte', 'Strict'].map((n) => [n, join(work, n + '.docx')]),
    ['Vorlage', join(work, 'Vorlage.dotx')],
    ['Paket', join(work, 'Paket.xml')],
    ['offer', join(business, 'offer-logo-table.pdf')],
    ['invoice', join(business, 'invoice.pdf')],
    ['rotated', join(business, 'rotated.pdf')],
    ['brief', join(business, 'letter.pdf')],
    ['roster', join(business, 'synthetic-roster.docx')],
    ['typeset', join(work, 'Satz.pdf')],
    ['layer', join(work, 'Unterlegt.pdf')],
    ['a4', join(work, 'A4.pdf')],
    ['gradient', join(work, 'Farbverlauf.pdf')],
    ['custom', join(work, 'Sonderschrift.pdf')],
    ['tilt', join(work, 'Gekippt.pdf')],
    ['skew', join(work, 'Geschert.pdf')],
    ['scan', join(work, 'Scan.pdf')],
  ]) {
    const initial = await hash(input),
      word = !input.endsWith('.pdf'),
      ext = word ? '.docx' : '.pdf';
    try {
      if (kind === 'skew') {
        await click('Einstellungen');
        await page.locator('label').filter({ hasText: 'Bildausgabe als Ersatz' }).locator('input').check();
        await click('Start');
      }
      await file(page, page.locator('.start-main'), [input]);
      await page.locator('.mx-title,dialog[aria-label=Hinweise]').first().waitFor({ timeout: 125000 });
      if (kind === 'scan') {
        await expect(popup).toContainText('Textebene');
        await snap('scan');
        continue;
      }
      await page.locator('.mx-paper').first().waitFor({ timeout: 3000 });
      if (kind === 'skew') {
        await click('Exportieren');
        await expect(popup).toContainText('Position nicht sicher bestimmbar');
        await expect(popup.locator('button.primary')).toBeDisabled();
        console.log('Ungesicherte Scherung blockiert');
        continue;
      }
      await snap(kind);
      if (kind === 'report') {
        await page.locator('.mx-page').fill('2');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
        await expect(page.locator('.mx-page')).toHaveValue('2');
        await page.locator('.mx-page').fill('1');
        await page.keyboard.press('Enter');
      }
      for (const mode of ['keep', 'masked']) {
        const name = ['letter', 'report'].includes(kind) ? mode : kind;
        if (mode === 'masked') {
          await click('Bereich schwärzen');
          const element = word ? page.locator('[data-image]').nth(1) : page.locator('.mx-paper').first();
          await element.scrollIntoViewIfNeeded();
          const rect = await element.boundingBox(),
            s = rect.width / 720;
          if (word) await drag(rect, 2, 2, rect.width * 0.65, rect.height * 0.8);
          else await drag(rect, 30 * s, 33 * s, 52 * s, 54 * s);
          await expect(page.locator('.mx-area')).toHaveCount(1, { timeout: 1500 });
          await snap(kind + '-mask');
        }
        await click('Exportieren');
        if (kind === 'custom') {
          const check = popup.locator('.mx-setting input');
          await expect(check).toBeChecked();
          await check.uncheck();
          await expect(popup.locator('button.primary')).toBeDisabled();
          await snap('fallback');
          const delta = await check.evaluate((el) => {
            const span = el.nextElementSibling;
            const r = el.getBoundingClientRect();
            return Math.abs(
              r.y +
                r.height / 2 -
                span.getBoundingClientRect().y -
                parseFloat(getComputedStyle(span).lineHeight) / 2,
            );
          });
          assert(delta <= 1);
          await check.check();
        }
        const button = popup.locator('button.primary');
        await expect(button).toBeEnabled({ timeout: 30000 });
        await snap(name + ext.slice(1));
        await saveAs(join(path, name + ext));
        await button.click();
        await expect(popup).toHaveCount(0);
        console.log(name + ext, 'saved');
        if (!['letter', 'report'].includes(kind)) break;
      }
    } catch (e) {
      failures.push(kind);
      console.log(kind, e.message.slice(0, 100), (await page.innerText('body')).slice(-300));
      await snap('failed-' + kind);
    } finally {
      if (await popup.count()) await page.keyboard.press('Escape');
      await click('Start');
      assert.equal(await hash(input), initial);
    }
  }
  assert.deepEqual(requests, []);
});
assert.deepEqual(failures, []);

import { launch } from './session.mjs';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
await launch(null, async ({ app, page, click, snap, requests }) => {
  await app.evaluate(({ shell }) => {
    globalThis.homepages = [];
    shell.openExternal = async (url) => {
      globalThis.homepages.push(url);
    };
  });
  await click('Einstellungen');
  await snap('settings');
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
});

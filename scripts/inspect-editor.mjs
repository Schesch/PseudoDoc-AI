// Endprüfung mit echtem Modell in einem frischen, temporären Browserprofil.
import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';

const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:4175';
assert.ok(origin === 'https://pseudodoc.org' || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
await mkdir('.runtime.nosync', { recursive: true });
const folder = await mkdtemp('.runtime.nosync/editor-');
let context;
try {
  context = await chromium.launchPersistentContext(folder + '/profile', {
    channel: process.argv.includes('--edge') ? 'msedge' : undefined,
    headless: true, acceptDownloads: true, viewport: { width: 1480, height: 1040 },
  });
  const page = context.pages()[0];
  const errors = [];
  let watching = false;
  context.on('request', request => {
    if (watching && /^https?:/.test(request.url())) errors.push('HTTP during session');
  });
  page.on('pageerror', () => errors.push('Page error'));
  page.on('dialog', dialog => dialog.accept());
  page.setDefaultTimeout(45000);

  async function setup() {
    await page.goto(origin + '/app/', { timeout: 75000 });
    await page.getByTestId('setup-start').click();
    await expect(page.getByTestId('file-input').or(page.getByRole('alert'))).toBeAttached({ timeout: 750000 });
    await expect(page.getByRole('alert')).toHaveCount(0);
    assert.ok(await page.evaluate(() => crossOriginIsolated && !!navigator.serviceWorker.controller));
  }

  async function check(format, offline) {
    const input = format === 'pdf' ? 'fixtures/web/text-de.pdf' : 'fixtures/word/text-de.docx';
    const original = await readFile(input);
    watching = true;
    await page.getByTestId('file-input').setInputFiles(input);
    await expect(page.getByTestId('export').or(page.getByRole('alert'))).toBeVisible({ timeout: 200000 });
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByTestId('export')).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 90000 }), page.getByTestId('export').click(),
    ]);
    assert.equal(download.suggestedFilename(), 'text-de_pseudodoc_redacted.' + format);
    const output = folder + (offline ? '/offline.' : '/online.') + format;
    await download.saveAs(output);
    await expect(page.locator('.export-done')).toBeVisible();
    const result = await readFile(output);
    assert.ok(!result.equals(original) && original.equals(await readFile(input)));
    if (format === 'pdf') {
      const text = execFileSync('pdftotext', [output, '-']).toString();
      assert.doesNotMatch(text, /Testini|nora\.testini@example\.org/i);
      assert.match(text, /PROJEKTVEREINBARUNG/);
    } else {
      const data = unzipSync(result);
      const xml = Object.keys(data).filter(k => k.endsWith('.xml')).map(k => strFromU8(data[k])).join('');
      assert.doesNotMatch(xml, /Bellini|HIDDEN_/i);
      assert.match(xml, /████/);
    }
    await page.locator('.header-actions .close-document,.export-done button').click();
    watching = false;
    assert.deepEqual(errors, []);
    console.log(format, offline ? 'offline' : 'online', result.length, 'Bytes, Original und Export geprüft, keine HTTP-Anfrage.');
  }

  await setup();
  const cdp = await context.newCDPSession(page);
  assert.deepEqual((await cdp.send('Page.getAppManifest')).errors, []);
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  await check('pdf', false);
  await check('docx', false);
  await context.setOffline(true);
  await setup();
  await check('pdf', true);
} finally {
  await context?.close();
  await rm(folder, { recursive: true, force: true, maxRetries: 3 });
}

// Endprüfung mit echtem Modell in einem frischen, temporären Browserprofil.
import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';

const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:4175';
assert.ok(origin === 'https://pseudodoc.org' || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const install = process.argv.includes('--install');
const manifestId = origin + '/app/';
await mkdir('.runtime.nosync', { recursive: true });
const folder = await mkdtemp('.runtime.nosync/editor-');
let context, control, installed = false;
async function assertNotInstalled() {
  await assert.rejects(control.send('PWA.getOsAppState', { manifestId }),
    error => error.message.endsWith('Unknown web-app manifest id ' + manifestId));
}
try {
  context = await chromium.launchPersistentContext(folder + '/profile', {
    channel: process.argv.includes('--edge') ? 'msedge' : install ? 'chromium' : undefined,
    headless: true, acceptDownloads: true, viewport: install ? null : { width: 1480, height: 1040 },
  });
  const browserTab = context.pages()[0];
  let page;
  const errors = [];
  let watching = false;
  context.on('request', request => {
    if (watching && /^https?:/.test(request.url())) errors.push('HTTP during session');
  });
  context.on('weberror', () => errors.push('Page error'));
  context.on('dialog', dialog => dialog.accept());
  context.setDefaultTimeout(45000);

  async function setup() {
    if (install) {
      [page] = await Promise.all([
        context.waitForEvent('page'), control.send('PWA.launch', { manifestId }),
      ]);
      await page.waitForURL(manifestId);
      await page.waitForFunction(() => matchMedia('(display-mode: standalone)').matches);
      console.log('Eigenes App-Fenster gestartet.');
    } else {
      page = browserTab;
      await page.goto(manifestId, { timeout: 75000 });
    }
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

  control = await context.newCDPSession(browserTab);
  if (install) await browserTab.goto(manifestId, { timeout: 75000 });
  else await setup();
  assert.deepEqual((await control.send('Page.getAppManifest')).errors, []);
  assert.deepEqual((await control.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  if (install) {
    await assertNotInstalled();
    await control.send('PWA.install', { manifestId, installUrlOrBundleUrl: manifestId });
    installed = true;
    await control.send('PWA.getOsAppState', { manifestId });
    await control.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' });
    await browserTab.goto('about:blank');
    await setup();
  }
  for (const offline of [false, true]) {
    if (offline) {
      await context.setOffline(true);
      await setup();
    }
    await check('pdf', offline);
    await check('docx', offline);
    if (install) await page.close();
  }
} finally {
  try {
    if (installed) {
      await control.send('PWA.uninstall', { manifestId });
      await assertNotInstalled();
      console.log('Web-App aus dem Testprofil entfernt.');
    }
  } finally {
    await context?.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}

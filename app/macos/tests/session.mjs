import { _electron as electron, expect } from '@playwright/test';
import { mkdtemp, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const here = fileURLToPath(new URL('../', import.meta.url));
export const work = join(here, '.work');
export const binary = process.platform === 'darwin' && process.env.PSEUDODOC_TEST_APP
  ? join(process.env.PSEUDODOC_TEST_APP, 'Contents/MacOS/PseudoDoc')
  : join(here, 'out.nosync/PseudoDoc.app/Contents/MacOS/PseudoDoc');
export async function launch(dir, check = async () => {}, { workerFailure = false } = {}) {
  const profile = dir || (await mkdtemp(join(work, 'smoke-')));
  const time = Date.now();
  const app = await electron.launch({
    executablePath: binary,
    // Nur im Testprozess die externe DNS-Auflösung von Chromium unterbinden.
    args: ['--user-data-dir=' + profile, '--host-resolver-rules=MAP * ~NOTFOUND'],
    timeout: 30000,
  });
  const page = await app.firstWindow({ timeout: 30000 });
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 240)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180));
  });
  const snap = async (name) => {
    await page.mouse.move(8, 8);
    await page.waitForTimeout(170);
    await page.screenshot({ path: join(work, name + '.png'), scale: 'css' });
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const click = async (name) => {
    // Bei schmalen Fenstern ist die Seitenleiste im Editor ausgeblendet.
    if (name === 'Start' && await page.locator('.mx-editor').isVisible() && !await button(name).first().isVisible()) {
      await page.locator('.mx-head button[title="Zurück"]').click();
    }
    await button(name).first().click();
  };
  const saveAs = (filePath) =>
    app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
    }, filePath);
  const requests = [];
  const close = async () => {
    await page.waitForTimeout(350);
    await app.close();
  };
  try {
    await page.waitForURL('https://pseudodoc.invalid/');
    await expect(
      page.locator('.start-main, .mx-loading:has(h2:not(:text-matches("laden|Loading|Caricamento")))'),
    ).toBeVisible({ timeout: 125000 });
    if (!(await page.locator('.start-main').count())) throw Error(await page.innerText('body'));
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) requests.push(req.resourceType());
    });
    console.log(
      'ready',
      Date.now() - time,
      'ms',
      await app.evaluate(({ app }) =>
        Math.round(app.getAppMetrics().reduce((n, m) => n + m.memory.workingSetSize, 0) / 1024),
      ),
      'MiB',
      profile,
    );
    expect(page.workers().filter((w) => w.url().endsWith('/worker.mjs')).length).toBe(1);
    const log = join(profile, 'session-test.json');
    await app.evaluate(async ({ BrowserWindow }, path) => {
      const session = BrowserWindow.getAllWindows()[0].webContents.session;
      await session.netLog.startLogging(path);
      globalThis.connectionCount = 0;
      process
        .getBuiltinModule('diagnostics_channel')
        .channel('net.client.socket')
        .subscribe(() => globalThis.connectionCount++);
    }, log);
    await check({ app, page, profile, snap, button, click, saveAs, requests });
    if (workerFailure) {
      // Das Betriebssystem beendet den Worker asynchron.
      await expect
        .poll(() => page.workers().filter((w) => w.url().endsWith('/worker.mjs')).length, { timeout: 20000 })
        .toBe(0);
    }
    const connects = await app.evaluate(async ({ BrowserWindow }) => {
      await BrowserWindow.getAllWindows()[0].webContents.session.netLog.stopLogging();
      return globalThis.connectionCount;
    });
    const trace = JSON.parse(await readFile(log, 'utf8'));
    await unlink(log);
    const urls = trace.events.filter((e) => /^https?:/.test(e.params?.url ?? ''));
    console.log(
      'HTTP(S) im Chromium-NetLog',
      urls.length,
      'Node-Verbindungen',
      connects,
      'Worker gesamt',
      page.workers().length,
      'Modell-Worker',
      page.workers().filter((w) => w.url().endsWith('/worker.mjs')).length,
    );
    expect(urls.length + connects).toBe(0);
    expect(page.workers().filter((w) => w.url().endsWith('/worker.mjs')).length).toBe(workerFailure ? 0 : 1);
  } catch (e) {
    console.log((await page.innerText('body').catch(() => '')).slice(-600));
    await snap('failure').catch(() => {});
    throw e;
  } finally {
    await close();
  }
  return profile;
}

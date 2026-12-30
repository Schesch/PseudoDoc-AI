/** Integration ab lokaler Pipe. Der synthetische Absender ersetzt nur die Windows-Shell. */
import { launch, work } from '../macos/tests/session.mjs';
import { dir } from '../macos/tests/samples.mjs';
import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import assert from 'node:assert/strict';

const paths = Array.from({length:10},(_,i) => join(dir,'Test ' + i + (i % 2 ? '.docx' : '.pdf')));
const profile = await mkdtemp(join(work,'jobs-'));
const output = await mkdtemp(join(work,'results-'));
await writeFile(join(profile,'output-folder.json'), JSON.stringify({version:1,dir:output}));
await launch(profile, async ({ app, page, click, snap, requests }) => {
  const binary = await app.evaluate(() => process.execPath);
  await app.evaluate(() => {
    globalThis.transports = [];
    process.getBuiltinModule('diagnostics_channel').channel('net.client.socket').subscribe(({ socket }) => {
      socket.once('connect', () => globalThis.transports.push(socket._handle?.constructor.name));
    });
  });
  const result = page.locator('footer button').first();
  const dialog = page.locator('dialog');
  await page.evaluate(() => {
    window.received = [];
    window.mac.listen((kind,data) => {
      if (kind === 'job') window.received.push([data.action, data.total, data.error, data.inputs.map(i => i.error).filter(Boolean)]);
    });
  });
  async function send(action, selected) {
    const key = randomUUID().replaceAll('-','');
    const server = createServer(socket => socket.end([action,selected.length,...(selected.length > 20 ? [] : selected)].join('\0')));
    server.listen('\\\\.\\pipe\\PseudoDoc-' + key);
    await once(server,'listening');
    const child = spawn(binary,['--user-data-dir=' + profile,'--pseudodoc=' + key], {windowsHide:true,stdio:'ignore'});
    try {
      await once(server,'connection',{signal:AbortSignal.timeout(20000)});
    } finally { server.close(); child.unref(); }
  }
  let n = 0;
  async function run(action, selected, status) {
    const start = Date.now();
    // Text und Bearbeiten bleiben im Dateimenü der App.
    if (['text', 'edit'].includes(action)) {
      await app.evaluate(({ Menu, dialog }, [id, filePaths]) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
        Menu.getApplicationMenu().getMenuItemById('batch-' + id).click();
      }, [action, selected]);
    } else await send(action, selected);
    await page.waitForFunction(count => window.received.length >= count, ++n);
    await expect(result).toContainText(status, {timeout:90000});
    console.log(action,status,Date.now()-start,'ms');
  }
  const lines = async list => {
    for (const f of list) {
      const text = f.endsWith('.pdf') ? execFileSync('pdftotext',[f,'-']).toString()
        : strFromU8(unzipSync(await readFile(f))['word/document.xml']);
      assert.doesNotMatch(text,/Waldhain|Lindenallee/);
      assert.match(text,/Person A/);
    }
  };
  try {
    await run('alias',paths,'10 / 10');
    const folder = join(output, 'PseudoDoc_001');
    const names = await readdir(folder);
    assert.equal(names.length,10);
    await lines(names.map(f => join(folder,f)));
    await result.click();
    await snap('batch-success');
    await page.keyboard.press('Escape');
    await run('custom',paths.slice(0,1),'1 / 1');
    await run('text',paths,'10 / 10');
    const text = await app.evaluate(({clipboard}) => clipboard.readText());
    assert.equal(text.match(/Dokument \d\d/g)?.length,10);
    assert.doesNotMatch(text,/Waldhain|Lindenallee|Test \d/);
    const bad = join(profile,'defekt.pdf');
    await writeFile(bad,'synthetic');
    await run('redact',[bad,paths[1]],'1 / 2');
    await result.click();
    await snap('batch-partial');
    await page.keyboard.press('Escape');
    await run('custom',Array(21).fill(paths[0]),'0 / 21');
    await expect(dialog).toContainText('20 Dateien');
    await page.keyboard.press('Escape');
    const big = join(profile,'gross.pdf');
    await writeFile(big,Buffer.alloc(8100000));
    await run('custom',Array(5).fill(big),'0 / 5');
    await expect(dialog).toContainText('40 MB');
    await page.keyboard.press('Escape');
    await expect(page.locator('.mx-row')).toHaveCount(0);
    await click('Einstellungen');
    await page.locator('label').filter({ hasText:'Vor dem Speichern' }).locator('input').check();
    await click('Start');
    const before = await readdir(output);
    await send('custom',paths.slice(0,2));
    await dialog.locator('.mx-paper img').first().waitFor();
    await snap('batch-cancel');
    await dialog.getByText('Abbrechen').click();
    await expect(result).toContainText('Abgebrochen');
    assert.deepEqual(await readdir(output),before);
    n++;
    await run('edit',paths,'10 / 10');
    await page.locator('.mx-title').waitFor();
    await click('Start');
    await expect(page.locator('.mx-row')).toHaveCount(10);
    await expect(page.locator('.mx-folder')).toHaveCount(1);
    await snap('batch-project');
    assert.deepEqual(requests,[]);
    const transports = await app.evaluate(() => globalThis.transports);
    // Zwei der acht Aufträge kommen direkt aus dem Dateimenü.
    assert.equal(n,8);
    assert.deepEqual(transports,Array(6).fill('Pipe'));
    console.log('Verbindungstyp je Auftrag',transports);
    console.log('Teilfehler, Grenzen, Abbruch, gemeinsames Projekt und Ausgaben geprüft.');
  } finally { console.log('Aufträge',await page.evaluate(() => window.received)); }
});

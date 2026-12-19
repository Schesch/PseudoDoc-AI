/** Installierte EXE und ihre echten Menüs, nur die Dateiauswahl ist vorgegeben. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { launch, work } from '../macos/tests/session.mjs';
import { dir } from '../macos/tests/samples.mjs';
import { join } from 'node:path';
import { mkdtemp, readdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const input = Array.from({length:10}, (_,i) => join(dir,'Test ' + i + (i % 2 ? '.docx' : '.pdf')));
const hash = async list => Promise.all(list.map(async f => createHash('sha256').update(await readFile(f)).digest('hex')));
const original = await hash(input);
const profile = await mkdtemp(join(work,'menu-'));
const output = await mkdtemp(join(work,'menu-output-'));
await writeFile(join(profile,'output-folder.json'), JSON.stringify({version:1,dir:output}));

await launch(profile, async ({ app, page, snap, saveAs, requests }) => {
  for (const [lang,label] of [['it','Elaborazione in serie'],['en','Batch processing'],['de','Stapelverarbeitung']]) {
    await page.locator('.mx-bar select').selectOption(lang);
    await expect.poll(() => app.evaluate(({ Menu }) => {
      const item = Menu.getApplicationMenu().getMenuItemById('batch');
      return [item.label,item.submenu.items.length];
    })).toEqual([label,5]);
  }
  await expect(page.locator('.mx-bar')).toContainText('Lokal gespeichert');
  await page.evaluate(() => {
    window.runs = [];
    window.mac.listen((event,job) => {
      if (event === 'job') window.runs.push([job.action,job.total,job.error || '',job.inputs.length]);
    });
  });
  const result = page.locator('footer button').first();
  const select = (action,files) => app.evaluate(({ Menu, dialog },[id,paths]) => {
    dialog.showOpenDialog = async (_win,opts) => ({
      canceled: !opts.properties.includes('multiSelections') || !paths.length, filePaths:paths,
    });
    Menu.getApplicationMenu().getMenuItemById('batch-' + id).click();
  },[action,files]);
  await select('quick',[]);
  // Ende während des Einlesens, danach schlägt der noch offene Export fehl.
  // Der Benutzer bleibt in der App und muss weiterarbeiten können.
  await saveAs(join(profile,'partial.txt'));
  await app.evaluate(async ({app},path) => {
    const fs = process.getBuiltinModule('fs/promises');
    const handle = await fs.open(path,'r');
    const proto = Object.getPrototypeOf(handle);
    await handle.close();
    const sync = proto.sync;
    proto.sync = async function () {
      proto.sync = sync;
      await new Promise(resolve => {
        globalThis.releaseWrite = resolve;
        setTimeout(resolve,15000);
      });
      throw Error('ENOSPC');
    };
    const stat = fs.lstat;
    fs.lstat = async function (file,...args) {
      if (file === path) {
        fs.lstat = stat;
        app.quit();
      }
      return stat.call(this,file,...args);
    };
  },input[0]);
  await page.evaluate(() => { window.write = window.pseudodoc.save('partial.txt',new Uint8Array([0])); });
  await expect.poll(() => app.evaluate(() => !!globalThis.releaseWrite)).toBe(true);
  await select('quick',input.slice(0,1));
  try {
    await expect.poll(() => page.evaluate(() => window.runs)).toEqual([['quick',1,'cancel',0]]);
  } finally { await app.evaluate(() => globalThis.releaseWrite()); }
  assert.equal(await page.evaluate(() => window.write), 'failed');
  await expect(result).toContainText('Abgebrochen');
  assert.deepEqual(await readdir(output),[]);
  assert(!(await readdir(profile)).includes('partial.txt'));
  for (const [action,n] of [['alias',10],['quick',1],['redact',2],['text',10],['edit',3]]) {
    const start = Date.now();
    await select(action,input.slice(0,n));
    await expect(result).toContainText(n + ' / ' + n, {timeout:90000});
    assert.deepEqual(await page.evaluate(() => window.runs.at(-1)),[action,n,'',n]);
    console.log(action,n,Date.now()-start,'ms');
  }
  assert.deepEqual(await hash(input),original);
  assert.deepEqual(await Promise.all((await readdir(output)).sort().map(async name => (await readdir(join(output,name))).length)),[10,1,2]);
  const clip = await app.evaluate(({clipboard}) => clipboard.readText());
  assert.equal(clip.match(/Dokument \d\d/g)?.length,10);
  assert.doesNotMatch(clip,/Waldhain|Lindenallee/);
  await page.locator('.mx-title').waitFor();
  await snap('menu-edit');
  assert.deepEqual(requests,[]);
  console.log('Menüs in drei Sprachen, Abbruch beim Einlesen mit Schreibfehler und alle fünf Folgeaufträge geprüft.');
});

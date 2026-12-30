// Native Integration über die installierten COM-Klassen im leeren Windows-Testkonto.
// Nur ohne vorhandenen Arbeitsbereich starten. Die erzeugten Ausgaben bleiben lokal.
import { _electron as electron, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { deserialize } from 'node:v8';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';

const work = fileURLToPath(new URL('./.work/', import.meta.url));
const root = join(process.env.LOCALAPPDATA,'PseudoDoc');
const binary = join(process.env.LOCALAPPDATA,'Programs','PseudoDoc','PseudoDoc.exe');
const files = (await readdir(join(work,'Auswahl'))).filter(f => /^Test \d\.(pdf|docx)$/.test(f))
  .map(f => join(work,'Auswahl',f));
assert.equal(files.length,10);
for (const name of ['LocalWorkspace/workspace.pdlocal','LocalWorkspace/workspace.pdlocal.writing','output-folder.json'])
  if (existsSync(join(root,name))) throw Error('Nur in einem leeren Testkonto ausführen.');
const digest = async f => createHash('sha256').update(await readFile(f)).digest('hex');
const original = await Promise.all(files.map(digest));
const command = (mode, list) => execFileSync(join(work,'SelectionTest.exe'), [mode,...list], {windowsHide:true,timeout:20000});
const app = await electron.launch({executablePath:binary, args:['--host-resolver-rules=MAP * ~NOTFOUND'],timeout:60000});
const page = await app.firstWindow();
const req = [];
const snap = name => page.screenshot({path:join(work,'shell-' + name + '.png'),scale:'css'});
try {
  await page.locator('.start-main').waitFor({timeout:125000});
  await expect(page.locator('.mx-row')).toHaveCount(0);
  page.on('request', r => { if (/^https?:/.test(r.url())) req.push(r.resourceType()); });
  await page.evaluate(() => {
    window.jobs = [];
    window.mac.listen((event, payload) => {
      if (event === 'job') window.jobs.push({action:payload.action, error:payload.error,
        total:payload.total, errors:payload.inputs.map(i => i.error).filter(Boolean)});
    });
  });
  const result = page.locator('footer button').first();
  let n = 0;
  async function run(mode, list, expected) {
    const started = Date.now();
    // Text und Bearbeiten bleiben im Dateimenü der App.
    if (['text', 'edit'].includes(mode)) {
      await app.evaluate(({ Menu, dialog }, [id, filePaths]) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
        Menu.getApplicationMenu().getMenuItemById('batch-' + id).click();
      }, [mode, list]);
    } else command(mode,list);
    await page.waitForFunction(count => window.jobs.length >= count, ++n, {timeout:30000});
    console.log(mode,await page.evaluate(() => window.jobs.at(-1)));
    await expect(result).toContainText(expected, {timeout:90000});
    console.log(mode,expected,Date.now()-started,'ms');
  }
  await run('alias',files,'10 / 10');
  await snap('ten');
  await result.click();
  const popup = page.locator('dialog');
  await snap('summary');
  await popup.getByText('Dateien kopieren').click();
  await expect(popup).toContainText('In die Zwischenablage');
  const copied = command('clipboard',[]).toString().trim().split(/\r?\n/);
  assert.equal(copied.length,10);
  const target = join(process.env.USERPROFILE,'PseudoDoc');
  const folders = (await readdir(target)).filter(f => /^PseudoDoc_\d+$/.test(f)).sort((a,b) => Number(a.slice(10))-Number(b.slice(10)));
  for (const name of copied) {
    const path = join(target,folders.at(-1),name);
    const text = path.endsWith('.pdf') ? execFileSync('pdftotext',[path,'-']).toString()
      : strFromU8(unzipSync(await readFile(path))['word/document.xml']);
    assert.match(text,/Person A/);
    assert.doesNotMatch(text,/Waldhain/);
  }
  await page.keyboard.press('Escape');
  await run('custom',files.slice(0,1),'1 / 1');
  await run('redact',files.slice(0,2),'2 / 2');
  await run('text',files,'10 / 10');
  const clip = await app.evaluate(({clipboard}) => clipboard.readText());
  assert.equal(clip.match(/Dokument \d\d/g)?.length,10);
  assert.doesNotMatch(clip,/Waldhain|Lindenallee|Test \d/);
  const bad = join(work,'defekt.pdf');
  await writeFile(bad,'synthetic');
  await run('redact',[files[1],bad],'1 / 2');
  await result.click();
  await snap('partial');
  await page.keyboard.press('Escape');
  await run('custom',Array(21).fill(files[0]),'0 / 21');
  await expect(popup).toContainText('20 Dateien');
  await snap('limit');
  await page.keyboard.press('Escape');
  await run('edit',files,'10 / 10');
  await page.locator('.mx-title').waitFor();
  await page.getByText('Start',{exact:true}).first().click();
  await expect(page.locator('.mx-row')).toHaveCount(10);
  await expect(page.locator('.mx-folder')).toHaveCount(1);
  await snap('project');
  await expect(page.locator('.mx-bar')).toContainText('Lokal gespeichert');
  assert.deepEqual(await Promise.all(files.map(digest)),original);
  assert.deepEqual(req,[]);
  // Ausschließlich das soeben erzeugte synthetische Testprojekt über beide Dialoge entfernen.
  const data = deserialize((await readFile(join(root,'LocalWorkspace/workspace.pdlocal'))).subarray(32));
  assert.equal(data.projects.length,1);
  assert.deepEqual(data.projects[0].docs.map(d => createHash('sha256').update(d.raw).digest('hex')).sort(), [...original].sort());
  await page.getByRole('button',{name:'Projekte',exact:true}).click();
  await page.locator('article [title^=Aus]').click();
  await popup.locator('button[type=submit]').click();
  await expect(popup).toContainText('Endgültig löschen?');
  await popup.locator('button[type=submit]').click();
  await expect(page.locator('article')).toHaveCount(0);
  await expect(page.locator('.mx-bar')).toContainText('Lokal gespeichert');
  console.log('Shell-Aufträge, Dateien, Text, Teilfehler und Originale geprüft.');
} catch (e) {
  console.log(await page.evaluate(() => window.jobs), (await page.innerText('body')).slice(-420));
  await snap('failure');
  throw e;
} finally { await app.close(); }

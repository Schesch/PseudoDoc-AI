/** Windows-Regressionen für die isolierte Sitzung und bereinigte Office-Metadaten. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { launch } from '../macos/tests/session.mjs';
import { file } from '../pro/tools/synthetic-pdf.mjs';

await launch(null, async ({ app, page, profile, click, saveAs, requests, snap }) => {
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
  await expect(page.locator('body')).not.toContainText('Beispielakte');
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.deepEqual(await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents;
    const prefs = wc.getLastWebPreferences();
    return [wc.session.getStoragePath(), prefs.sandbox, prefs.contextIsolation, prefs.nodeIntegration];
  }), [null, true, true, false]);
  const open = (name, buffer) => file(page, page.locator('.start-main'), [{
    name, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(buffer),
  }]);
  const sentence = 'La signora Livia Monteverde rappresenta Bosco Chiaro S.r.l.';
  const parts = {
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'docProps/core.xml': strToU8('<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Testatelier</dc:creator></cp:coreProperties>'),
    'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>'+sentence+'</w:t></w:r></w:p></w:body></w:document>'),
  };
  const tooLarge = zipSync({ ...parts, 'docProps/core.xml': new Uint8Array(4_000_001) });
  const dialog = page.locator('dialog');
  await open('Grenze.docx', tooLarge);
  await expect(dialog).toContainText('Grenze.docx');
  await snap('oversize');
  await page.keyboard.press('Escape');
  await expect(page.locator('.start-main')).toBeEnabled();
  await open('Metadaten.docx', zipSync(parts));
  await page.locator('.mx-title').waitFor();
  const target = join(profile, 'Test.docx');
  await saveAs(target);
  await click('Exportieren');
  await snap('metadata');
  await click('Datei speichern');
  await expect(dialog).toHaveCount(0);
  const output = await readFile(target);
  const exported = unzipSync(output);
  assert(!Object.keys(exported).some(path => path.startsWith('docProps/')));
  assert(!Object.values(exported).some(data => Buffer.from(data).includes('Testatelier')));
  const doc = strFromU8(exported['word/document.xml']);
  assert.match(doc, /rappresenta/);
  assert.doesNotMatch(doc, /Monteverde|Bosco Chiaro/);
  assert.equal(await page.evaluate(() => window.pseudodoc.save('Test.docx', new Uint8Array([0]))), 'failed');
  assert.deepEqual(await readFile(target), output);
  assert.deepEqual(failures, []);
  assert.deepEqual(requests, []);
  console.log('RAM-Sitzung, Sandbox, Word-Größenlimit, Metadaten und Überschreibschutz geprüft.');
});

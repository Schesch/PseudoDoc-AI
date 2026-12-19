/** Kaltstart ohne Debug-Schnittstelle. Synthetischer Absender wie im Pipe-Test. */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { strFromU8, unzipSync } from 'fflate';
import { dir, root } from '../macos/tests/samples.mjs';

const exe = join(resolve(process.argv[3]), 'PseudoDoc.exe');
const profile = await mkdtemp(join(root, 'release-profile-'));
const output = await mkdtemp(join(root, 'release-results-'));
await writeFile(join(profile, 'output-folder.json'), JSON.stringify({ version: 1, dir: output }));
const key = randomUUID().replaceAll('-', '');
const list = [join(dir, 'Test 0.pdf'), join(dir, 'Test 1.docx')];
const server = createServer(socket => socket.end(['alias',list.length,...list].join('\0')));
server.listen('\\\\.\\pipe\\PseudoDoc-' + key);
await once(server, 'listening');
const start = Date.now();
let child, exited;
try {
  child = spawn(exe, ['--user-data-dir=' + profile, '--pseudodoc=' + key,
    '--host-resolver-rules=MAP * ~NOTFOUND'], { windowsHide: true, stdio: 'ignore' });
  await once(child, 'spawn');
  exited = once(child, 'exit');
  const folder = join(output, 'PseudoDoc_001');
  for (;;) {
    assert.equal(child.exitCode, null, 'App vorzeitig beendet');
    const files = await readdir(folder).catch(e => { if (e.code !== 'ENOENT') throw e; return []; });
    if (files.length === 2) {
      await wait(800);
      assert.equal(files.filter(f => f.endsWith('.pdf')).length, 1);
      assert.equal(files.filter(f => f.endsWith('.docx')).length, 1);
      for (const file of files) {
        const path = join(folder,file);
        const text = file.endsWith('.pdf') ? execFileSync('pdftotext',[path,'-']).toString()
          : strFromU8(unzipSync(await readFile(path))['word/document.xml']);
        assert.match(text,/Person A/);
        assert.doesNotMatch(text,/Waldhain|Lindenallee/);
      }
      console.log('Kaltstart und zwei geprüfte Ausgaben in',Date.now()-start,'ms');
      break;
    }
    assert(Date.now()-start < 90000, 'Keine Ausgabe im Testordner');
    await wait(250);
  }
} finally {
  server.close();
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    // Ausschließlich das von diesem Test geöffnete Fenster normal schließen.
    try {
      const request = execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',
        '(Get-Process -Id ' + child.pid + ' -ErrorAction Stop).CloseMainWindow()'],
        { windowsHide: true, encoding: 'utf8' });
      assert.equal(request.trim(), 'True', 'Testfenster hat keine Schließanforderung erhalten');
      const result = await Promise.race([exited, wait(45000,null,{ref:false})]);
      assert.equal(result?.[0],0,'Testfenster nicht regulär geschlossen');
    } finally { child.unref(); }
  }
}

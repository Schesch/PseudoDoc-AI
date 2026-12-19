/** Windows-Kandidat vor Authenticode. Die Test-EXE für Playwright bleibt getrennt. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, openSync, readSync, closeSync, statSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const local = createRequire(new URL('./.work/package.json', import.meta.url));
const { createPackage, getRawHeader } = local('@electron/asar');
const { FuseVersion, FuseV1Options: option, FuseState, flipFuses, getCurrentFuseWire } = local('@electron/fuses');
const { NtExecutable, NtExecutableResource } = local('resedit');
const [stage, source] = process.argv.slice(2);
const exe = join(stage, 'PseudoDoc.exe');
const archive = join(stage, 'resources', 'app.asar');
const sha = value => createHash('sha256').update(value).digest('hex');
const settings = {
  [option.RunAsNode]: false,
  [option.EnableCookieEncryption]: true,
  [option.EnableNodeOptionsEnvironmentVariable]: false,
  [option.EnableNodeCliInspectArguments]: false,
  [option.EnableEmbeddedAsarIntegrityValidation]: true,
  [option.OnlyLoadAppFromAsar]: true,
  [option.LoadBrowserProcessSpecificV8Snapshot]: false,
  [option.GrantFileProtocolExtraPrivileges]: false,
  [option.WasmTrapHandlers]: true,
};

assert(!existsSync(join(stage, 'resources', 'app')));
if (source) {
  assert(!existsSync(archive));
  await createPackage(source, archive);
}
assert(!existsSync(archive + '.unpacked'));
const { header, headerString, headerSize } = getRawHeader(archive);
const integrity = [{ file: 'resources\\app.asar', alg: 'sha256', value: sha(headerString) }];
if (source) {
  const binary = NtExecutable.from(readFileSync(exe));
  const resources = NtExecutableResource.from(binary);
  resources.replaceResourceEntry({
    type: 'INTEGRITY', id: 'ELECTRONASAR', lang: 1033, codepage: 65001,
    bin: new TextEncoder().encode(JSON.stringify(integrity)).buffer,
  });
  resources.outputResource(binary);
  writeFileSync(exe, Buffer.from(binary.generate()));
  assert.equal(await flipFuses(exe, { version: FuseVersion.V1, strictlyRequireAllFuses: true, ...settings }), 1);
}

// Die eingebettete Ressource und die Schalter aus der fertigen EXE zurücklesen.
const actual = await getCurrentFuseWire(exe);
for (const [k,v] of Object.entries(settings)) assert.equal(actual[k], v ? FuseState.ENABLE : FuseState.DISABLE);
const pe = NtExecutable.from(readFileSync(exe), { ignoreCert: true });
const entries = NtExecutableResource.from(pe).entries.filter(r => r.type === 'INTEGRITY' && r.id === 'ELECTRONASAR');
assert.equal(entries.length, 1);
assert.deepEqual(JSON.parse(Buffer.from(entries[0].bin).toString('utf8')), integrity);

// Die externen Modellgewichte bleiben privat. Alle Inhalte einschließlich aller
// Modellblöcke werden im Archiv ohne vollständige zweite Kopie im RAM geprüft.
let files = 0;
const fd = openSync(archive, 'r');
function check(dir) {
  for (const entry of Object.values(dir.files)) {
    if (entry.files) { check(entry); continue; }
    assert(!entry.unpacked && !entry.link && entry.integrity?.algorithm === 'SHA256');
    const { blockSize, blocks, hash } = entry.integrity;
    assert.equal(blockSize, 4 * 1024 * 1024);
    const digest = createHash('sha256');
    let position = 8 + headerSize + Number(entry.offset);
    assert(Number.isSafeInteger(position) && position + entry.size <= statSync(archive).size);
    assert.equal(blocks.length, Math.ceil(entry.size / blockSize));
    for (let i = 0; i < blocks.length; i++) {
      const buf = Buffer.alloc(Math.min(blockSize, entry.size - i * blockSize));
      assert.equal(readSync(fd, buf, 0, buf.length, position), buf.length);
      assert.equal(sha(buf), blocks[i]);
      digest.update(buf);
      position += buf.length;
    }
    assert.equal(digest.digest('hex'), hash);
    files++;
  }
}
try { check(header); } finally { closeSync(fd); }
assert(header.files['main.cjs'] && header.files['manifest.json'] && header.files['package.json']);
console.log('Electron-Schalter und ASAR-Integrität geprüft, Dateien',files);

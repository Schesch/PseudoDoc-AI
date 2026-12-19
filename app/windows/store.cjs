'use strict';
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { serialize, deserialize } = require('node:v8');
const { createHash } = require('node:crypto');
const hash = (data) => createHash('sha256').update(data).digest();
const limit = 512_000_000;
const empty = () => ({ version: 2, projects: [], office: [], preferences: null });
// Ein einziges versioniertes Abbild inklusive der Originalbytes. Keine Duplikate im Browserprofil.
module.exports = function storage(home, writeNewFile) {
  const dir = join(home, 'LocalWorkspace'),
    file = join(dir, 'workspace.pdlocal'),
    draft = file + '.writing';
  let queue = Promise.resolve(),
    blocked = false,
    seq = 0,
    size = 0;
  async function load() {
    try {
      if ((await fs.realpath(home)).toLowerCase() !== home.toLowerCase()) throw Error();
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const folder = await fs.lstat(dir);
      if (!folder.isDirectory() || (await fs.realpath(dir)).toLowerCase() !== dir.toLowerCase()) throw Error();
      await fs.unlink(draft).catch((e) => {
        if (e.code !== 'ENOENT') throw e;
      });
      const entry = await fs.lstat(file).catch((e) => {
        if (e.code === 'ENOENT') return null;
        throw e;
      });
      if (!entry) return { dir, size, data: empty() };
      if (!entry.isFile() || entry.nlink !== 1 || entry.size > limit) throw Error();
      const raw = await fs.readFile(file);
      size = raw.length;
      const body = raw.subarray(32);
      if (!hash(body).equals(raw.subarray(0, 32))) throw Error();
      const data = deserialize(body);
      if (data.version !== 2 || !Array.isArray(data.projects) || !Array.isArray(data.office)) throw Error();
      return { dir, size, data };
    } catch {
      blocked = true;
      return { dir, size, error: true };
    }
  }
  function save(data, version) {
    if (
      blocked ||
      !Number.isSafeInteger(version) ||
      version <= seq ||
      data?.version !== 2 ||
      !Array.isArray(data.projects) ||
      !Array.isArray(data.office)
    )
      return Promise.resolve({ error: true });
    seq = version;
    queue = queue
      .then(async () => {
        if (version < seq) return { skipped: true };
        const body = serialize(data);
        if (body.length + 32 > limit) throw Error();
        await writeNewFile(draft, Buffer.concat([hash(body), body]));
        try {
          await fs.rename(draft, file);
        } catch (error) {
          await fs.unlink(draft);
          throw error;
        }
        size = body.length + 32;
        return { size };
      })
      .catch(() => ({ error: true }));
    return queue;
  }
  return { load, save, flush: () => queue };
};

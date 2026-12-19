'use strict';
const { app } = require('electron');
const { spawnSync, execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { connect } = require('node:net');
const { basename, dirname, join, win32 } = require('node:path');
const { realpathSync, lstatSync } = require('node:fs');
const fs = require('node:fs/promises');

const helper = join(dirname(process.execPath), 'PseudoDoc.Explorer.exe');
const actions = ['quick', 'alias', 'redact', 'text', 'edit'];
const valid = (path) => /^[a-z]:\\/i.test(path) && !/[:*?"<>|\x00-\x1f/]/.test(path.slice(2))
  && win32.normalize(path) === path && !/(?:^|\\)(?:con|nul|prn|aux|com[1-9]|lpt[1-9])(?:\.|\\|$)/i.test(path);
const supported = (name) => /\.(pdf|docx|dotx|xml)$/i.test(name);
const invoke = (mode, input) => spawnSync(helper, [mode], {
  input, windowsHide: true, timeout: 5000, stdio: ['pipe', 'ignore', 'ignore'],
}).status === 0;
// Der Editor benötigt für das lokale Benutzerprofil keine Shell-Erweiterung.
// Andere Laufwerke nur nach positiver Prüfung als lokale Datenträger zulassen.
function localDir(path) {
  if (!valid(path)) return false;
  const system = process.env.SystemDrive?.toLowerCase();
  if (path.slice(0, 2).toLowerCase() !== system) return invoke('--directory', path);
  try {
    let current = path.slice(0, 3);
    for (const part of path.slice(3).split('\\')) {
      current = join(current, part);
      if (!lstatSync(current).isDirectory()) return false;
    }
    return realpathSync.native(path).toLowerCase() === path.toLowerCase();
  } catch { return false; }
}
const copyFiles = (paths) => paths.length > 0 && paths.every(valid) && invoke('--copy', paths.join('\0'));
async function loginState(change) {
  if (process.windowsStore) {
    const mode = change === undefined ? 'status' : change ? 'enable' : 'disable';
    const state = await new Promise(resolve => execFile(helper, ['--startup-' + mode],
      { windowsHide: true, timeout: 8000 }, error => {
        if (!error) resolve(true);
        else if (error.code === 2 && !error.killed && !error.signal) resolve(false);
        else resolve(null);
      })).catch(() => null);
    if (change !== undefined && change !== state) throw Error('Autostart nicht bestätigt');
    return state;
  }
  const options = { name: 'PseudoDoc', path: process.execPath };
  if (change !== undefined) app.setLoginItemSettings({ ...options, openAtLogin: change });
  return app.getLoginItemSettings(options).openAtLogin;
}

async function readInput(path) {
  const name = basename(path) || 'Explorer';
  if (!valid(path) || !localDir(dirname(path))) return { name, error: 'unavailable' };
  if (!supported(name)) return { name, error: 'format' };
  try {
    const before = await fs.lstat(path, { bigint: true });
    if (!before.isFile() || (await fs.realpath(path)).toLowerCase() !== path.toLowerCase())
      return { name, error: 'reference' };
    if (before.size > 10000000n) return { name, error: 'size' };
    if (!before.size) throw Error();
    const file = await fs.open(path, 'r');
    try {
      const current = await file.stat({ bigint: true });
      if (!current.isFile() || current.ino !== before.ino || current.dev !== before.dev || current.size !== before.size)
        throw Error();
      const bytes = Buffer.alloc(Number(current.size));
      if ((await file.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw Error();
      const after = await file.stat({ bigint: true });
      if (after.size !== current.size || after.mtimeNs !== current.mtimeNs) throw Error();
      return { name, bytes };
    } finally { await file.close(); }
  } catch { return { name, error: 'unavailable' }; }
}

function receive(key) {
  return new Promise((resolve, reject) => {
    const pipe = connect('\\\\.\\pipe\\PseudoDoc-' + key);
    const chunks = [];
    let size = 0;
    pipe.setTimeout(8000, () => pipe.destroy(Error()));
    pipe.on('error', reject);
    pipe.on('data', chunk => {
      size += chunk.length;
      if (size > 2_000_000) pipe.destroy(Error());
      else chunks.push(chunk);
    });
    pipe.on('end', () => {
      const [action, raw, ...paths] = Buffer.concat(chunks).toString('utf8').split('\0');
      const total = Number(raw);
      if (!actions.includes(action) || !Number.isSafeInteger(total) || total < 1 ||
          (total > 20 ? paths.length !== 0 : paths.length !== total)) return reject(Error());
      resolve({ id: randomUUID(), total, paths, action });
    });
  });
}

const launchData = () => ({ key: app.commandLine.getSwitchValue('pseudodoc') });
let handler;
const waiting = [];
function dispatch({key} = {}) {
  const next = /^[0-9a-f]{32}$/.test(key) ? receive(key).catch(() => ({
    id: randomUUID(), total: 1, action: 'quick', paths: [], error: 'unavailable',
  })) : null;
  if (handler) handler(next);
  else waiting.push(next);
}
function listen() {
  dispatch(launchData());
  app.on('second-instance', (_e, _argv, _cwd, data) => dispatch(data));
}
function attach(fn) {
  handler = fn;
  for (const next of waiting.splice(0)) handler(next);
}
module.exports = { launchData, listen, attach, readInput, copyFiles, localDir, supported, valid, loginState };

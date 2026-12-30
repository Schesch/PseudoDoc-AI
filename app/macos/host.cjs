'use strict';
const { app, Menu, Tray, nativeImage, Notification, shell, dialog, clipboard, ipcMain } = require('electron');
const { join, basename, extname, parse } = require('node:path');
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { randomUUID } = require('node:crypto');
const actions = ['custom', 'redact', 'alias'];
const valid = (name) => /\.(pdf|docx|dotx|xml)$/i.test(name);
function resultName(input, n) {
  const suffix =
    (n > 1 ? '_' + String(n).padStart(2, '0') : '') +
    '_pseudodoc_redacted' +
    extname(input)
      .toLowerCase()
      .replace(/\.(dotx|xml)$/, '.docx');
  let base = parse(input)
    .name.replace(/(?:_pseudodoc_redacted)+$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^\.+/, '');
  const chars = Array.from(base || 'Dokument');
  while (Buffer.byteLength(chars.join('') + suffix) > 255) chars.pop();
  return chars.join('') + suffix;
}
async function readInput(path) {
  const name = basename(path);
  try {
    if (!valid(name)) return { name, error: 'format' };
    const item = await fs.lstat(path);
    if (!item.isFile() || item.isSymbolicLink() || (await fs.realpath(path)) !== path)
      return { name, error: 'reference' };
    if (item.size > 10000000) return { name, error: 'size' };
    if (!item.size || !item.blocks) return { name, error: 'unavailable' };
    const handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const meta = await handle.stat();
      if (!meta.isFile() || meta.ino !== item.ino || meta.dev !== item.dev || meta.size !== item.size)
        throw Error();
      const bytes = Buffer.alloc(meta.size);
      if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw Error();
      return { name, bytes };
    } finally {
      await handle.close();
    }
  } catch {
    return { name, error: 'unavailable' };
  }
}

module.exports = ({ win, bridge, trusted, writes, writeNewFile, sealed, locale }) => {
  const storage = require('./store.cjs')(app.getPath('userData'), writeNewFile);
  const defaultDir = join(app.getPath('home'), 'PseudoDoc');
  const pref = join(app.getPath('userData'), 'output-folder.json');
  const t = (de, it, en) => ({ de, it, en })[locale()] || en;
  let dir = defaultDir,
    settings = {},
    ready = false,
    quitting = false,
    active = null,
    latest = [],
    folder = '',
    progress = '',
    pending = [],
    busy = false;
  let drained = false,
    previousFailure;
  const show = () => {
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
    }
  };
  const emit = (type, payload) => {
    if (!win.isDestroyed()) win.webContents.send('mac-event', type, payload);
  };
  const icon = nativeImage.createFromPath(join(__dirname, 'icon.png')).resize({ width: 17, height: 17 });
  const tray = new Tray(icon);
  const status = () => progress || t('Bereit', 'Pronto', 'Ready');
  const reveal = () => {
    if (folder) void shell.openPath(folder);
  };
  const copy = () => latest.length > 0 && bridge.copyFiles(latest);
  const stop = () => {
    if (active) {
      active.cancel = true;
      emit('stop', active.id);
    }
  };
  function menu() {
    tray.setToolTip('PseudoDoc · ' + status());
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: t('PseudoDoc öffnen', 'Apri PseudoDoc', 'Open PseudoDoc'), click: show },
        { label: status() + (pending.length ? ' · +' + pending.length : ''), enabled: false },
        { label: t('Abbrechen', 'Annulla', 'Cancel'), enabled: !!active, click: stop },
        {
          label: t('Letztes Ergebnis', 'Ultimo risultato', 'Last result'),
          click: () => {
            show();
            emit('result');
          },
        },
        {
          label: t('Letzten Ausgabeordner öffnen', 'Apri ultima cartella', 'Open last output folder'),
          enabled: !!folder,
          click: reveal,
        },
        { label: t('Dateien kopieren', 'Copia file', 'Copy files'), enabled: !!latest.length, click: copy },
        { type: 'separator' },
        {
          label: t('Einstellungen …', 'Impostazioni …', 'Settings…'),
          click: () => {
            show();
            emit('settings');
          },
        },
        { label: t('Beenden', 'Esci', 'Quit'), click: () => app.quit() },
      ]),
    );
  }
  menu();
  async function writable() {
    try {
      await fs.access(dir, constants.W_OK);
      return true;
    } catch {
      return dir === defaultDir && !(await fs.lstat(dir).catch(() => null));
    }
  }
  const receive = () => {
    if (quitting) return;
    for (let raw; (raw = bridge.next()); ) {
      const job = JSON.parse(raw);
      if (
        !actions.includes(job.action) ||
        !Array.isArray(job.paths) ||
        !job.paths.length ||
        !job.paths.every((p) => typeof p === 'string' && p.startsWith('/') && !p.includes('\0'))
      )
        continue;
      if (pending.length >= 32) {
        progress = t('Warteschlange voll', 'Coda piena', 'Queue full');
        menu();
        continue;
      }
      if (ready) {
        job.options = { ...settings };
        job.dir = dir;
        emit('queued', job.id);
      }
      pending.push(job);
      menu();
    }
    void pump();
  };
  async function pump() {
    if (!ready || !sealed() || busy || active || !pending.length || quitting) return;
    const job = (active = {
      dir,
      options: { ...settings },
      ...pending.shift(),
      outputs: [],
      folder: '',
      cancel: false,
    });
    progress = t('Vorbereiten', 'Preparazione', 'Preparing');
    menu();
    job.options.global = !!job.options.global;
    if (!job.options.services) job.error = 'disabled';
    if (job.paths.length > 20) job.error = 'count';
    let total = 0;
    const inputs = [];
    if (!job.error)
      for (const path of job.paths) {
        if (job.cancel) break;
        const item = await readInput(path);
        total += item.bytes?.length || 0;
        if (total > 40000000) {
          job.error = 'total';
          break;
        }
        inputs.push(item);
      }
    if (job.action === 'edit' || job.options.preview || job.error) show();
    emit('job', {
      total: job.paths.length,
      id: job.id,
      action: job.action,
      error: job.cancel ? 'cancel' : job.error,
      inputs: job.error ? [] : inputs,
    });
    menu();
  }
  receive();
  const timer = setInterval(receive, 300);
  if (!pending.length && !app.getLoginItemSettings().wasOpenedAtLogin) show();
  app.on('activate', show);
  app.on('second-instance', show);
  win.on('close', (e) => {
    if (drained) return;
    e.preventDefault();
    if (quitting) return;
    if (settings.background || active || pending.length || busy) win.hide();
    else setImmediate(() => app.quit());
  });
  // Der Fensterknopf und ⌘Q müssen die letzte Schreibbestätigung abwarten.
  // Ein später Fehler kehrt ins Fenster zurück. Erst der nächste bewusste
  // Beenden-Versuch darf den bestehenden Verwerfen-Dialog öffnen.
  app.on('before-quit', async (e) => {
    if (drained) return;
    e.preventDefault();
    if (quitting) return;
    quitting = true;
    stop();
    pending = [];
    let snapshot, result;
    let failed = false;
    do {
      snapshot = storage.flush();
      const completed = await Promise.allSettled([...writes]);
      failed ||= completed.some((x) => x.status === 'rejected');
      result = await snapshot;
    } while (storage.flush() !== snapshot || writes.size);
    if (failed || (result?.error && previousFailure !== snapshot)) {
      previousFailure = snapshot;
      quitting = false;
      show();
      return;
    }
    drained = true;
    app.quit();
  });
  win.webContents.on('will-prevent-unload', (event) => {
    if (!event.defaultPrevented) {
      quitting = false;
      drained = false;
    }
  });
  app.on('will-quit', () => {
    clearInterval(timer);
    tray.destroy();
  });
  async function output(job, input, bytes) {
    if (!valid(input) || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 200000000) throw Error();
    if (!job.folder) {
      if (job.dir === defaultDir) await fs.mkdir(job.dir, { recursive: true, mode: 0o700 });
      if (!(await fs.lstat(job.dir)).isDirectory()) throw Error();
      for (let n = 1; n < 100000; n++) {
        const next = join(job.dir, 'PseudoDoc_' + String(n).padStart(3, '0'));
        try {
          await fs.mkdir(next, { mode: 0o700 });
          job.folder = next;
          break;
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
        }
      }
    }
    if (!job.folder || job.cancel) throw Error();
    for (let n = 1; n <= 100; n++) {
      if (job.cancel) throw Error();
      const target = join(job.folder, resultName(input, n));
      try {
        await writeNewFile(target, bytes);
        job.outputs.push(target);
        return;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
    throw Error();
  }
  ipcMain.handle('mac', async (event, op, arg) => {
    if (!trusted(event) || !sealed() || (quitting && !['save', 'finish', 'progress'].includes(op)))
      return { error: true };
    try {
      if (op === 'homepage' && arg === undefined) {
        await shell.openExternal('https://alexlaimer.com/');
        return true;
      }
      if (op === 'notifications') return { notifications: bridge.notifications() };
      if (op === 'load') {
        const snapshot = await storage.load();
        const raw = await fs.readFile(pref, 'utf8').catch(() => null);
        if (raw) {
          const stored = JSON.parse(raw);
          if (stored.version === 1 && typeof stored.dir === 'string') dir = stored.dir;
        }
        return {
          ...snapshot,
          notifications: bridge.notifications(),
          destination: dir,
          writable: await writable(),
          login: app.getLoginItemSettings().openAtLogin,
        };
      }
      if (op === 'save') return storage.save(arg.data, arg.seq);
      if (op === 'ready') {
        settings = arg;
        ready = true;
        menu();
        receive();
        return true;
      }
      if (op === 'busy') {
        if (arg && (busy || active)) return false;
        busy = !!arg;
        void pump();
        return true;
      }
      if (op === 'choose' || op === 'reset') {
        if (op === 'reset') {
          dir = defaultDir;
          await fs.unlink(pref).catch((e) => {
            if (e.code !== 'ENOENT') throw e;
          });
        } else {
          const select = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
          if (!select.canceled && select.filePaths.length === 1) {
            const chosen = select.filePaths[0];
            await fs.access(chosen, constants.W_OK);
            const tmp = pref + '.' + randomUUID();
            await writeNewFile(tmp, Buffer.from(JSON.stringify({ version: 1, dir: chosen })));
            try {
              await fs.rename(tmp, pref);
            } finally {
              await fs.unlink(tmp).catch(() => {});
            }
            dir = chosen;
          }
        }
        return { destination: dir, writable: await writable() };
      }
      if (op === 'login') {
        app.setLoginItemSettings({ openAtLogin: !!arg });
        return app.getLoginItemSettings().openAtLogin;
      }
      if (op === 'reveal') {
        reveal();
        return true;
      }
      if (op === 'copy') return copy();
      if (op === 'uninstall') {
        if (quitting || !ready || active || busy || pending.length || writes.size || arg !== undefined)
          return { error: true };
        // Ausschließlich das gerade laufende Paket, niemals einen IPC-Pfad entfernen.
        const bundle = join(process.execPath, '../../..');
        if (!app.isPackaged || !bundle.endsWith('.app') ||
            process.execPath !== join(bundle, 'Contents/MacOS/PseudoDoc') ||
            app.getAppPath() !== join(bundle, 'Contents/Resources/app') ||
            await fs.realpath(bundle) !== bundle) throw Error();
        const cancel = t('Abbrechen', 'Annulla', 'Cancel');
        const uninstall = t('Daten löschen und deinstallieren', 'Elimina i dati e disinstalla', 'Delete data and uninstall');
        const choice = dialog.showMessageBoxSync(win, {
          type: 'warning', buttons: [cancel, uninstall], defaultId: 0, cancelId: 0,
          message: t('PseudoDoc deinstallieren?', 'Disinstallare PseudoDoc?', 'Uninstall PseudoDoc?'),
          detail: t(
            'Alle lokalen Projekte, Originalkopien, Bearbeitungen, Bibliotheken, Zuordnungen und Einstellungen werden endgültig gelöscht. Externe Originale, Exporte und Backups bleiben erhalten. Die App wird in den Papierkorb verschoben.',
            'Tutti i progetti locali, le copie degli originali, le modifiche, le librerie, le associazioni e le impostazioni saranno eliminati definitivamente. Originali esterni, esportazioni e backup resteranno intatti. L’app sarà spostata nel Cestino.',
            'All local projects, original copies, edits, libraries, mappings and settings will be permanently deleted. External originals, exports and backups are kept. The app will move to the Trash.',
          ),
        });
        if (choice !== 1) return false;
        quitting = true;
        try {
          if (app.getLoginItemSettings().openAtLogin) app.setLoginItemSettings({ openAtLogin: false });
          await storage.erase();
        } catch (error) {
          quitting = false;
          throw error;
        }
        try {
          await shell.trashItem(bundle);
        } catch {
          dialog.showMessageBoxSync(win, {
            type: 'warning',
            message: t(
              'Lokale Daten gelöscht. Bitte die App nach dem Beenden im Finder in den Papierkorb verschieben.',
              'Dati locali eliminati. Dopo la chiusura sposta l’app nel Cestino con il Finder.',
              'Local data deleted. After the app closes, move it to the Trash in Finder.',
            ),
          });
        }
        drained = true;
        app.quit();
        return true;
      }
      if (op === 'clear') {
        folder = '';
        latest = [];
        progress = '';
        menu();
        return true;
      }
      if (op === 'show') {
        show();
        return true;
      }
      const job = active;
      if (!job || arg?.id !== job.id) return { error: true };
      if (op === 'progress') {
        progress = String(arg.label).slice(0, 90);
        menu();
        return !job.cancel;
      }
      if (op === 'cancel') {
        stop();
        return true;
      }
      if (
        op === 'write' &&
        !job.cancel &&
        ['custom', 'redact', 'alias'].includes(job.action) &&
        Number.isInteger(arg.index) &&
        job.paths[arg.index]
      ) {
        const pendingWrite = output(job, basename(job.paths[arg.index]), arg.bytes);
        writes.add(pendingWrite);
        try {
          await pendingWrite;
          return true;
        } finally {
          writes.delete(pendingWrite);
        }
      }
      if (op === 'finish') {
        const n =
          job.action === 'text' || job.action === 'edit'
            ? Math.max(0, Math.min(job.paths.length, arg.count))
            : job.outputs.length;
        const message =
          n +
          ' / ' +
          job.paths.length +
          ' ' +
          t('Dokumente verarbeitet', 'documenti elaborati', 'documents processed');
        progress = job.cancel ? t('Abgebrochen', 'Annullato', 'Cancelled') + ' · ' + message : message;
        latest = job.outputs;
        folder = latest.length ? job.folder : '';
        if (!latest.length && job.folder) await fs.rmdir(job.folder).catch(() => {});
        let copied = false;
        if (!job.cancel && n && job.action !== 'edit') {
          if (job.action === 'text' || job.options.auto === 'text') {
            if (typeof arg.text === 'string' && arg.text.length > 0 && arg.text.length < 5000000) {
              clipboard.writeText(arg.text);
              copied = true;
            }
          } else if (job.options.auto === 'files') copied = copy();
          if (folder && job.options.reveal) reveal();
        }
        active = null;
        menu();
        if (!job.options.reveal || !folder || n < job.paths.length) {
          if (Notification.isSupported()) {
            const note = new Notification({ title: 'PseudoDoc', body: progress, silent: true });
            note.on('failed', () => menu());
            note.on('click', () => {
              show();
              emit('result');
            });
            note.show();
          }
        }
        return { copied, count: n, folder: !!folder, cancel: job.cancel };
      }
    } catch {
      return { error: true };
    }
    return { error: true };
  });
};

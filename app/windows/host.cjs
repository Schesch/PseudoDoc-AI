'use strict';
const { app, Menu, Tray, Notification, shell, dialog, clipboard, ipcMain } = require('electron');
const { join, basename, parse } = require('node:path');
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { randomUUID } = require('node:crypto');

function resultName(input, n) {
  const { name, ext } = parse(input);
  const suffix = (n === 1 ? '' : '_' + String(n).padStart(2, '0')) +
    '_pseudodoc_redacted' + ext.toLowerCase().replace(/\.(dotx|xml)$/, '.docx');
  const base = name.replace(/(?:_pseudodoc_redacted)+$/i, '').replace(/^\.+/, '') || 'Dokument';
  return Array.from(base).slice(0, 110).join('') + suffix;
}

module.exports = ({ win, bridge, trusted, writes, writeNewFile, sealed, locale }) => {
  const user = app.getPath('userData');
  const storage = require('./store.cjs')(user, writeNewFile);
  const pref = join(user, 'output-folder.json');
  const standard = join(app.getPath('home'), 'PseudoDoc');
  const pending = [];
  let active, busy = false, settings, folder = '', latest = [], dir = standard, progress = '';
  let quitting = false, drained = false, previousFailure;
  const t = (de, it, en) => ({ de, it, en })[locale()] || en;
  const show = () => {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  };
  const emit = (kind, payload) => win.webContents.send('mac-event', kind, payload);
  const reveal = () => { if (folder && bridge.localDir(folder)) void shell.openPath(folder); };
  const warn = message => {
    show();
    void dialog.showMessageBox(win, { type: 'warning', title: 'PseudoDoc', message });
  };
  const copy = () => {
    if (bridge.copyFiles(latest)) return true;
    warn(t('Dateien konnten nicht kopiert werden. Bitte im Ausgabeordner auswählen.',
      'Copia non riuscita. Seleziona i file nella cartella di destinazione.',
      'Could not copy files. Select them in the output folder.'));
    return false;
  };
  const stop = () => {
    if (!active) return;
    active.cancel = true;
    emit('stop', active.id);
  };
  const tray = new Tray(join(__dirname, 'icon.png'));
  tray.on('click', show);
  function menu() {
    const status = (progress || t('Bereit', 'Pronto', 'Ready')) + (pending.length ? ' · +' + pending.length : '');
    tray.setToolTip('PseudoDoc · ' + status);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: t('PseudoDoc öffnen', 'Apri PseudoDoc', 'Open PseudoDoc'), click: show },
      { label: status, enabled: false },
      { label: t('Abbrechen', 'Annulla', 'Cancel'), enabled: !!active, click: stop },
      { label: t('Letztes Ergebnis', 'Ultimo risultato', 'Last result'), click: () => { show(); emit('result'); } },
      { label: t('Ausgabeordner öffnen', 'Apri cartella', 'Open output folder'), enabled: !!folder, click: reveal },
      { label: t('Dateien kopieren', 'Copia file', 'Copy files'), enabled: !!latest.length, click: copy },
      { type: 'separator' },
      { label: t('Einstellungen …', 'Impostazioni …', 'Settings…'), click: () => { show(); emit('settings'); } },
      { label: t('Beenden', 'Esci', 'Quit'), click: () => app.quit() },
    ]));
  }
  menu();

  async function pump() {
    if (!settings || !sealed() || quitting || busy || active || !pending.length) return;
    const job = active = { cancel: false, outputs: [], folder: '', dir, options: settings, ...pending.shift() };
    progress = t('Vorbereiten', 'Preparazione', 'Preparing');
    menu();
    if (!job.fromMenu && !job.options.services) job.error = 'disabled';
    if (job.total > 20) job.error = 'count';
    let total = 0;
    const inputs = [];
    if (!job.error) for (const path of job.paths) {
      if (job.cancel) break;
      const item = await bridge.readInput(path);
      total += item.bytes?.length || 0;
      if (total > 40000000) { job.error = 'total'; break; }
      inputs.push(item);
    }
    // Ein später Speicherfehler kann das Beenden verhindern. Auch dann muss der
    // Renderer den abgebrochenen Auftrag abschließen und den Snapshot freigeben.
    if (win.isDestroyed()) return;
    if (!quitting && (job.action === 'edit' || job.options.preview || job.error)) show();
    emit('job', { total: job.total, id: job.id, action: job.action,
      error: job.cancel ? 'cancel' : job.error, inputs: job.error || job.cancel ? [] : inputs });
  }
  let incoming = Promise.resolve();
  function enqueue(next) {
    if (!next) return show();
    incoming = incoming.then(async () => {
      const job = await next;
      if (quitting) return;
      if (pending.length >= 32) {
        progress = t('Warteschlange voll', 'Coda piena', 'Queue full');
        menu();
        return;
      }
      if (settings) {
        job.dir = dir;
        job.options = settings;
        emit('queued', job.id);
      }
      pending.push(job);
      menu();
      void pump();
    });
  }
  bridge.attach(enqueue);
  let selecting = false;
  win.on('select-files', async action => {
    if (quitting || selecting) return;
    selecting = true;
    try {
      show();
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        properties: ['openFile', 'multiSelections', 'dontAddToRecent'],
        filters: [{ name: 'PDF / Word', extensions: ['pdf','docx','dotx','xml'] }],
      });
      if (canceled || !filePaths.length || quitting) return;
      enqueue({ id: randomUUID(), fromMenu: true, action, total: filePaths.length,
        paths: filePaths.length > 20 ? [] : filePaths });
    } catch {
      warn(t('Dateiauswahl fehlgeschlagen.', 'Selezione dei file non riuscita.', 'Could not select files.'));
    } finally { selecting = false; }
  });
  win.on('close', e => {
    if (drained) return;
    e.preventDefault();
    if (quitting) return;
    if (settings?.background || active || pending.length || busy) win.hide();
    else setImmediate(() => app.quit());
  });
  // Beim Beenden erst den letzten Autosave und alle exklusiven Schreibvorgänge abwarten.
  app.on('before-quit', async e => {
    if (drained) return;
    e.preventDefault();
    if (quitting) return;
    quitting = true;
    stop();
    let snapshot, result, failed = false;
    do {
      snapshot = storage.flush();
      const completed = await Promise.allSettled([...writes]);
      failed ||= completed.some(x => x.status === 'rejected');
      result = await snapshot;
    } while (storage.flush() !== snapshot || writes.size);
    if (failed || (result?.error && previousFailure !== snapshot)) {
      previousFailure = snapshot;
      quitting = false;
      show();
      void pump();
      return;
    }
    drained = true;
    app.quit();
  });
  win.webContents.on('will-prevent-unload', event => {
    if (!event.defaultPrevented) {
      quitting = drained = false;
      void pump();
    }
  });
  app.on('will-quit', () => tray.destroy());

  async function output(job, input, bytes) {
    if (!bridge.supported(input) || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 200000000)
      throw Error();
    if (!job.folder) {
      if (job.dir === standard) await fs.mkdir(standard, { recursive: true });
      if (!bridge.localDir(job.dir)) throw Error();
      for (let n = 1; n < 100000 && !job.cancel; n++) {
        const path = join(job.dir, 'PseudoDoc_' + String(n).padStart(3, '0'));
        try { await fs.mkdir(path); job.folder = path; break; }
        catch (error) { if (error.code !== 'EEXIST') throw error; }
      }
    }
    if (!job.folder || !bridge.localDir(job.folder)) throw Error();
    for (let n = 1; n <= 100 && !job.cancel; n++) {
      const target = join(job.folder, resultName(input, n));
      try {
        await writeNewFile(target, bytes);
        job.outputs.push(target);
        return;
      } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    throw Error();
  }
  async function destination() {
    const writable = bridge.localDir(dir)
      ? await fs.access(dir, constants.W_OK).then(() => true, () => false)
      : dir === standard && await fs.lstat(dir).then(() => false, e => e.code === 'ENOENT');
    return { destination: dir, writable };
  }
  async function finish(job, arg) {
    const count = ['text','edit'].includes(job.action) ? Math.min(job.total, Math.max(0, arg.count)) : job.outputs.length;
    progress = (job.cancel ? t('Abgebrochen', 'Annullato', 'Cancelled') + ' · ' : '') +
      count + ' / ' + job.total + ' ' + t('Dokumente verarbeitet', 'documenti elaborati', 'documents processed');
    latest = job.outputs;
    folder = latest.length ? job.folder : '';
    if (!latest.length && job.folder) void fs.rmdir(job.folder).catch(() => {});
    let copied = false;
    try {
      if (!job.cancel && count && job.action !== 'edit') {
        if (job.action === 'text' || job.options.auto === 'text') {
          if (typeof arg.text === 'string' && arg.text.length && arg.text.length < 5000000) {
            await clipboard.writeText(arg.text);
            copied = true;
          }
        } else if (job.options.auto === 'files') copied = copy();
        if (folder && job.options.reveal) reveal();
      }
      if (!quitting && (count < job.total || (job.action === 'text' && !copied))) show();
      if (!quitting && Notification.isSupported() && (!job.options.reveal || !folder || count < job.total)) {
        const note = new Notification({ title: 'PseudoDoc', body: progress, silent: true });
        note.on('click', () => { show(); emit('result'); });
        note.show();
      }
      return { copied, count, folder: !!folder, cancel: job.cancel };
    } finally {
      active = null;
      menu();
      setImmediate(pump);
    }
  }
  ipcMain.handle('mac', async (event, op, arg) => {
    if (!trusted(event) || !sealed() || (quitting && !['save','finish','progress'].includes(op))) return { error: true };
    try {
      if (op === 'homepage' && arg === undefined) { await shell.openExternal('https://alexlaimer.com/'); return true; }
      // Windows liefert keinen verlässlichen Zustellstatus für einzelne Benachrichtigungen.
      if (op === 'notifications') return { notifications: -1 };
      if (op === 'load') {
        const snapshot = await storage.load();
        const raw = await fs.readFile(pref, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; });
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved.version !== 1 || typeof saved.dir !== 'string' || !bridge.valid(saved.dir)) throw Error();
          dir = saved.dir;
        }
        return { ...snapshot, store: !!process.windowsStore, ...await destination(), notifications: -1, login: await bridge.loginState() };
      }
      if (op === 'save') return storage.save(arg.data, arg.seq);
      if (op === 'ready') { settings = arg; menu(); void pump(); return true; }
      if (op === 'busy') {
        if (arg && (busy || active)) return false;
        busy = !!arg;
        void pump();
        return true;
      }
      if (op === 'choose' || op === 'reset') {
        if (op === 'reset') {
          await fs.unlink(pref).catch(e => { if (e.code !== 'ENOENT') throw e; });
          dir = standard;
        } else {
          const selected = await dialog.showOpenDialog(win, { properties: ['openDirectory','dontAddToRecent'] });
          if (!selected.canceled) {
            const path = selected.filePaths[0];
            if (!bridge.localDir(path)) throw Error();
            await fs.access(path, constants.W_OK);
            const tmp = pref + '.' + randomUUID();
            await writeNewFile(tmp, Buffer.from(JSON.stringify({version: 1, dir: path})));
            try { await fs.rename(tmp, pref); } finally { await fs.unlink(tmp).catch(() => {}); }
            dir = path;
          }
        }
        return destination();
      }
      if (op === 'login') return await bridge.loginState(!!arg);
      if (op === 'reveal') { reveal(); return true; }
      if (op === 'copy') return copy();
      if (op === 'clear') { latest = []; folder = progress = ''; menu(); return true; }
      if (op === 'show') { show(); return true; }
      const job = active;
      if (!job || job.id !== arg?.id) return { error: true };
      if (op === 'progress') { progress = String(arg.label).slice(0,90); menu(); return !job.cancel; }
      if (op === 'cancel') { stop(); return true; }
      if (op === 'write' && !job.cancel && ['custom','quick','alias','redact'].includes(job.action)
          && Number.isInteger(arg.index) && job.paths[arg.index]) {
        const pendingWrite = output(job, basename(job.paths[arg.index]), arg.bytes);
        writes.add(pendingWrite);
        try { await pendingWrite; return true; } finally { writes.delete(pendingWrite); }
      }
      if (op === 'finish') return await finish(job, arg);
    } catch { return { error: true }; }
    return { error: true };
  });
};

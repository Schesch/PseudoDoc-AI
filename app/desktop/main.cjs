'use strict';
const { app, BrowserWindow, dialog, ipcMain, session, Menu } = require('electron');
const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { readFile, open, lstat, unlink } = require('node:fs/promises');
const { join, basename, extname, parse } = require('node:path');
const { Readable } = require('node:stream');

const mac = process.platform === 'darwin' && app.isPackaged;
const windows = process.platform === 'win32';
const native = mac || windows;
const explorer = windows ? require('./explorer.cjs') : null;
if (windows && (process.windowsStore || !app.commandLine.hasSwitch('user-data-dir'))) {
  // Das MSIX erhält einen eigenen, von Windows verwalteten Speicher. Keine
  // Dateien der früheren Testinstallation öffnen, verschieben oder löschen.
  const local = process.windowsStore
    ? join(process.env.LOCALAPPDATA, 'Packages', 'Dr.AlexLaimer.PseudoDocDesktop_srrfdtmnjzryc', 'LocalState')
    : join(process.env.LOCALAPPDATA, 'PseudoDoc');
  require('node:fs').mkdirSync(local, { recursive: true });
  app.setPath('userData', local);
  app.setPath('sessionData', local);
}
const origin = 'https://pseudodoc.invalid/';
const root = join(__dirname, 'ui');
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.html': 'text/html; charset=utf-8', '.wasm': 'application/wasm' };
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-breakpad');
if (windows && !process.windowsStore) app.setAppUserModelId('PseudoDoc.Desktop');
app.on('window-all-closed', () => app.quit());

async function files() {
  const manifest = JSON.parse(await readFile(join(__dirname, 'manifest.json'), 'utf8'));
  const allowed = new Map();
  for (const { path, sha256, size } of manifest) {
    if (!/^(index\.html|worker\.mjs|(?:assets|models)\/[\w./-]+)$/.test(path) || path.includes('..')) throw Error();
    const file = join(root, path);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    if (hash.digest('hex') !== sha256) throw Error();
    allowed.set(origin + (path === 'index.html' ? '' : path), { file, size });
  }
  return allowed;
}

async function writeNewFile(path, bytes) {
  // Bei einem Namenskonflikt scheitert bereits open. Nur die eigene neue Datei aufräumen.
  const handle = await open(path, 'wx', 0o600);
  let created;
  try {
    try {
      created = await handle.stat({ bigint: true });
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    const current = await lstat(path, { bigint: true }).catch(() => null);
    if (created && current?.isFile() && current.dev === created.dev && current.ino === created.ino) {
      await unlink(path);
    }
    throw error;
  }
}

async function start() {
  if (mac && !require('./install.cjs')(app, dialog)) return;
  const bridge = mac ? require('./services.node') : explorer;
  const allowed = await files();
  const ram = session.fromPartition('pseudodoc', { cache: false });
  // Die URL wird ausschließlich im Prozess aufgelöst. Nach dem Aufwärmen fällt auch diese Freigabe weg.
  let sealed = false;
  const clipboardWrite = (sender, permission) =>
    sealed && sender?.getURL() === origin && permission === 'clipboard-sanitized-write';
  ram.setPermissionRequestHandler((sender, permission, respond) => respond(clipboardWrite(sender, permission)));
  ram.setPermissionCheckHandler(clipboardWrite);
  ram.on('will-download', event => event.preventDefault());
  ram.webRequest.onBeforeRequest((request, respond) => {
    const local = !sealed && request.method === 'GET' && allowed.has(request.url);
    respond({ cancel: !local && !request.url.startsWith('blob:' + origin) && !request.url.startsWith('data:') });
  });
  ram.protocol.handle('https', request => {
    const resource = allowed.get(request.url);
    if (sealed || request.method !== 'GET' || !resource) return new Response(null, { status: 403 });
    const { file, size } = resource;
    const type = mime[extname(file)] || 'application/octet-stream';
    const extra = file.endsWith('worker.mjs') ? {
      'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; connect-src 'self'; worker-src 'self' blob:",
    } : {};
    return new Response(Readable.toWeb(createReadStream(file)), {
      headers: { ...headers, ...extra, 'Content-Type': type, 'Content-Length': String(size) },
    });
  });
  if (!native) Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    ...(mac ? { show: false, titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 19, y: 17 } } : {}),
    title: 'PseudoDoc Desktop', width: 1400, height: 900, minWidth: 1024, minHeight: 710,
    backgroundColor: '#f5f6f8', icon: join(__dirname, 'icon.png'),
    webPreferences: {
      session: ram, ...(native ? {backgroundThrottling:false} : {}), contextIsolation: true, sandbox: true, nodeIntegration: false,
      webSecurity: true, webviewTag: false, spellcheck: false, devTools: !app.isPackaged,
      preload: join(__dirname, 'preload.cjs'),
    },
  });
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  const trusted = e => e.sender === contents && e.senderFrame === contents.mainFrame && e.senderFrame.url === origin;
  let language = app.getLocale().split('-')[0];
  if (native) {
    const installMenu = require('./menu.cjs');
    language = 'de';
    installMenu(win, language);
    ipcMain.on('menu-locale', (e, locale) => {
      if (!trusted(e) || !['de', 'it', 'en'].includes(locale) || language === locale) return;
      language = locale;
      installMenu(win, language);
    });
  }
  contents.on('will-prevent-unload', event => {
    const prompts = {
      de: ['Zurück', 'Schließen', 'Ungesicherte Änderungen verwerfen?'],
      it: ['Indietro', 'Chiudi', 'Scartare le modifiche non salvate?'],
      en: ['Back', 'Close', 'Discard unsaved changes?'],
    };
    const [back, close, message] = prompts[language] || prompts.en;
    if (dialog.showMessageBoxSync(win, {
      type: 'question', buttons: [back, close], cancelId: 0, defaultId: 0, message,
    }) === 1) event.preventDefault();
  });
  ipcMain.handle('seal', e => {
    if (!trusted(e)) return false;
    allowed.clear();
    sealed = true;
    return true;
  });
  const writes = new Set();
  let saving = false;
  ipcMain.handle('save', async (e, name, bytes) => {
    if (!sealed || !trusted(e) || saving || typeof name !== 'string' || name !== basename(name) ||
        /[<>:"/\\|?*\x00-\x1f]/.test(name) || !(bytes instanceof Uint8Array) ||
        !bytes.length || bytes.length > 200_000_000) return 'failed';
    const extension = extname(name).toLowerCase();
    if (!(native && extension === '.xlsx') && !['.pdf', '.docx', '.txt', '.pdpro', '.pdlibrary', '.csv'].includes(extension)) return 'failed';
    saving = true;
    try {
      const target = await dialog.showSaveDialog(win, {
        defaultPath: name, filters: [{ name: extension.slice(1).toUpperCase(), extensions: [extension.slice(1)] }],
        properties: mac ? ['createDirectory'] : ['dontAddToRecent'],
      });
      if (target.canceled || !target.filePath) return 'cancelled';
      const path = target.filePath;
      if (extname(path).toLowerCase() !== extension || path.slice(parse(path).root.length).includes(':') ||
          path.startsWith('\\\\')) return 'failed';
      if (windows && (!explorer.valid(path) || !explorer.localDir(parse(path).dir))) return 'failed';
      const write = writeNewFile(path, bytes);
      if (native) writes.add(write);
      try { await write; } finally { writes.delete(write); }
      return 'saved';
    } catch { return 'failed'; }
    finally { saving = false; }
  });
  if (native) require('./host.cjs')({win, bridge, trusted, writes, writeNewFile, sealed:()=>sealed, locale:()=>language});
  await win.loadURL(origin);
}

if (native && !app.requestSingleInstanceLock(explorer?.launchData() ?? {})) app.quit();
else {
  explorer?.listen();
  app.whenReady().then(start).catch(() => {
    dialog.showErrorBox('PseudoDoc Desktop', native ? ({
      de:'Lokale KI oder App beschädigt. Bitte das vollständige Paket neu installieren.',
      it:'IA locale o app danneggiati. Reinstallare il pacchetto completo.'
    }[app.getLocale().split('-')[0]] || 'Local AI or app damaged. Reinstall the entire package.') :
    'Start fehlgeschlagen. Bitte das vollständige App-Paket prüfen.');
    app.quit();
  });
}

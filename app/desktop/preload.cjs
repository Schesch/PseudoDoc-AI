const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pseudodoc', {
  seal: () => ipcRenderer.invoke('seal'),
  save: (name, bytes) => ipcRenderer.invoke('save', name, bytes),
});

if (process.platform === 'darwin' || process.platform === 'win32') {
  ipcRenderer.on('menu-action', (_event, action) => {
    if (action === 'open' || action === 'new') window.dispatchEvent(new Event('pseudodoc:' + action));
  });
  window.addEventListener('DOMContentLoaded', () => {
    const sync = () => ipcRenderer.send('menu-locale', document.documentElement.lang);
    new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    sync();
  }, { once: true });
}

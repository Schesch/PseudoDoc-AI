contextBridge.exposeInMainWorld('mac', {
  call: (op, arg) => ipcRenderer.invoke('mac', op, arg),
  listen: (fn) => {
    const handler = (_event, kind, data) => fn(kind, data);
    ipcRenderer.on('mac-event', handler);
    return () => ipcRenderer.removeListener('mac-event', handler);
  },
});

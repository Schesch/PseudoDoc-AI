'use strict';
const { app, Menu, dialog } = require('electron');
module.exports = (win, language) => {
  const t = (de, it, en) => ({ de, it, en })[language] || en;
  const action = (id, label, accelerator) => ({
    id, label, accelerator, click: () => { win.show(); win.webContents.send('mac-event', id); },
  });
  const batch = (id, label, accelerator) => ({
    id: 'batch-' + id, label, accelerator, click: () => win.emit('select-files', id),
  });
  const separator = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: t('&Datei','&File','&File'), submenu: [
      action('open', t('Dokument öffnen …','Apri documento …','Open document…'), 'Ctrl+O'),
      action('new', t('Neues Projekt …','Nuovo progetto …','New project…'), 'Ctrl+N'),
      { id: 'batch', label: t('Stapelverarbeitung','Elaborazione in serie','Batch processing'), submenu: [
        batch('quick', t('Schnellverarbeitung …','Elaborazione rapida …','Quick processing…'), 'Ctrl+Shift+O'),
        batch('alias', t('Pseudonymisieren …','Pseudonimizza …','Pseudonymise…')),
        batch('redact', t('Schwärzen …','Oscura …','Redact…')),
        batch('text', t('Für KI als Text kopieren …','Copia come testo per IA …','Copy as text for AI…')),
        batch('edit', t('Gemeinsam bearbeiten …','Modifica insieme …','Edit together…')),
      ] },
      separator, action('settings', t('Einstellungen …','Impostazioni …','Settings…'), 'Ctrl+,'),
      separator, { label: t('Beenden','Esci','Quit'), accelerator: 'Ctrl+Q', click: () => app.quit() },
    ] },
    { label: t('&Bearbeiten','&Modifica','&Edit'), submenu: [
      { role: 'cut', label: t('Ausschneiden','Taglia','Cut') },
      { role: 'copy', label: t('Kopieren','Copia','Copy') },
      { role: 'paste', label: t('Einfügen','Incolla','Paste') },
      { role: 'selectAll', label: t('Alles auswählen','Seleziona tutto','Select all') },
    ] },
    { label: t('&Hilfe','&Aiuto','&Help'), submenu: [
      { label: t('Über PseudoDoc','Informazioni su PseudoDoc','About PseudoDoc'),
        click: () => dialog.showMessageBox(win, { title: 'PseudoDoc Desktop', message: 'PseudoDoc ' +
          require('./package.json').version + ' · Windows x64', detail: 'Dr. Alex Laimer · AGPL-3.0-or-later' }) },
    ] },
  ]));
};

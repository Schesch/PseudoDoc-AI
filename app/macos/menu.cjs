'use strict';
const { app, Menu } = require('electron');

/** Native Menürollen für Eingabefelder. Öffnen und Anlegen bleiben hinter den Sperren des Editors. */
module.exports = function installMenu(win, language) {
  const t = (de, it, en) => ({ de, it, en })[language];
  const action = (command) => () => {
    if (!win.isDestroyed()) {
      win.show();
      win.webContents.send('mac-event', command);
    }
  };
  app.setAboutPanelOptions({
    applicationName: 'PseudoDoc',
    applicationVersion: require('./package.json').version,
    copyright: 'PseudoDoc Desktop',
  });
  const separator = { type: 'separator' };
  const menu = Menu.buildFromTemplate([
    {
      label: 'PseudoDoc',
      submenu: [
        {
          label: 'Dr. Alex Laimer ↗',
          click: () =>
            require('electron')
              .shell.openExternal('https://alexlaimer.com/')
              .catch(() => {}),
        },
        { role: 'about', label: t('Über PseudoDoc', 'Informazioni su PseudoDoc', 'About PseudoDoc') },
        {
          id: 'settings',
          label: t('Einstellungen …', 'Impostazioni …', 'Settings…'),
          accelerator: 'Command+,',
          click: action('settings'),
        },
        separator,
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        separator,
        { role: 'quit' },
      ],
    },
    {
      label: t('Ablage', 'File', 'File'),
      submenu: [
        {
          id: 'open',
          label: t('Dokument öffnen …', 'Apri documento …', 'Open document…'),
          accelerator: 'Command+O',
          click: action('open'),
        },
        {
          id: 'new',
          label: t('Neues Projekt …', 'Nuovo progetto …', 'New project…'),
          accelerator: 'Command+N',
          click: action('new'),
        },
        separator,
        { role: 'close' },
      ],
    },
    {
      label: t('Bearbeiten', 'Modifica', 'Edit'),
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        separator,
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: t('Fenster', 'Finestra', 'Window'),
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }],
    },
  ]);
  Menu.setApplicationMenu(menu);
};

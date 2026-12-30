'use strict';

const { execFileSync } = require('node:child_process');

const copyBundle = (dir) => require('./services.node').install(dir);
const openApp = (path) => execFileSync('/usr/bin/open', ['-n', path]);

// Vor dem ersten Fenster und dem Öffnen des Arbeitsbereichs prüfen.
module.exports = function continueStartup(app, dialog, install = copyBundle, open = openApp) {
  // Separate Testprofile würden beim Neustart ohne ihre Startparameter laufen.
  if (app.isInApplicationsFolder() || app.commandLine.hasSwitch('user-data-dir') ||
      app.getLoginItemSettings().wasOpenedAtLogin) return true;

  const lang = app.getLocale().split('-')[0];
  const t = (de, it, en) => ({ de, it })[lang] || en;
  const choice = dialog.showMessageBoxSync({
    type: 'question',
    message: t(
      'PseudoDoc im Ordner „Programme“ installieren?',
      'Installare PseudoDoc nella cartella Applicazioni?',
      'Install PseudoDoc in Applications?',
    ),
    detail: t(
      'Für einen zuverlässigen Start und die Nutzung der Finder-Dienste empfehlen wir die Installation unter „Programme“.',
      'Per avviare PseudoDoc e usare i servizi del Finder in modo affidabile, ti consigliamo di installare l’app in Applicazioni.',
      'We recommend installing PseudoDoc in Applications so the app and Finder services can start reliably.',
    ),
    buttons: [
      t('Installieren und starten', 'Installa e avvia', 'Install and open'),
      t('Später', 'Più tardi', 'Later'),
    ],
    defaultId: 0, cancelId: 1,
  });
  if (choice !== 0) return true;

  const result = install('/Applications');
  if (result === 'installed') {
    app.releaseSingleInstanceLock();
    try {
      open('/Applications/PseudoDoc.app');
    } catch {
      dialog.showMessageBoxSync({
        type: 'info',
        message: t(
          'Installation abgeschlossen. Bitte PseudoDoc über „Programme“ öffnen.',
          'Installazione completata. Apri PseudoDoc dalla cartella Applicazioni.',
          'Installation complete. Open PseudoDoc from Applications.',
        ),
        buttons: ['OK'],
      });
    }
    app.quit();
    return false;
  }
  dialog.showMessageBoxSync({
    type: 'info',
    message: result === 'exists'
      ? t('PseudoDoc ist bereits installiert.', 'PseudoDoc è già installato.', 'PseudoDoc is already installed.')
      : t('Installation fehlgeschlagen.', 'Installazione non riuscita.', 'Installation failed.'),
    detail: t(
      'Diese Kopie startet am aktuellen Ort. Zum Installieren PseudoDoc beenden und die App im Finder in den Ordner „Programme“ ziehen.',
      'Questa copia si aprirà dalla posizione attuale. Per installarla, esci da PseudoDoc e trascina l’app nella cartella Applicazioni nel Finder.',
      'This copy will open from its current location. To install, quit PseudoDoc and drag the app to Applications in Finder.',
    ),
    buttons: ['OK'],
  });
  return true;
};

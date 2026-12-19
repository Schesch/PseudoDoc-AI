import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

// Die Referenzoberfläche bleibt im Mac-Quellbaum. Nur ihr Windows-Build erhält
// die Betriebssystemtexte und Tastenkürzel. Geänderte Vorlagen beim Bau melden.
const terms = new Map([
  ['Rechtsklick → Dienste', 'Rechtsklick → PseudoDoc'],
  ['clic destro → Servizi.', 'clic destro → PseudoDoc.'],
  ['right-click → Services.', 'right-click → PseudoDoc.'],
  ['macOS steuert die Sichtbarkeit im Menü „Dienste“.', 'Rechtsklick auf Dateien → PseudoDoc. Beim MSI ggf. „Weitere Optionen anzeigen“ wählen.'],
  ['Finder → clic destro → Servizi. macOS gestisce visibilità e notifiche.', 'Clic destro sui file → PseudoDoc. Con MSI può servire “Mostra altre opzioni”.'],
  ['Finder → right-click → Services. macOS controls visibility and notifications.', 'Right-click files → PseudoDoc. For MSI installs, try “Show more options”.'],
  ['checked={info.login}', 'disabled={info.login == null} checked={info.login === true}'],
  ["{t('Bei Anmeldung starten', 'Avvia al login', 'Launch at login')}",
    "{info.login == null ? t('Autostart unbekannt · In Windows prüfen', 'Avvio automatico sconosciuto · Verifica in Windows', 'Startup status unknown · Check Windows settings') : t('Bei Anmeldung starten', 'Avvia al login', 'Launch at login')}"],
  ['Beim Schließen in der Menüleiste aktiv bleiben', 'Nach dem Schließen im Infobereich aktiv bleiben'],
  ['Resta nella barra dei menu alla chiusura', 'Resta attivo nell’area di notifica alla chiusura'],
  ['Stay in menu bar after closing', 'Stay in the notification area after closing'],
  ['macOS', 'Windows'],
]);
export const windows = {
  name: 'windows-shell',
  setup(build) {
    build.onLoad({ filter: /[\\/]macos[\\/]src[\\/](Editor|Preferences|main|jobs)\.tsx?$/ }, async ({ path }) => {
      let contents = await readFile(path, 'utf8');
      if (path.endsWith('Preferences.tsx')) {
        // Längere Texte zuerst, da manche Bezeichnungen mehrfach vorkommen.
        for (const [from, to] of [...terms].sort(([a],[b]) => b.length - a.length)) {
          if (!contents.includes(from)) throw Error('Windows-Übersetzung prüfen: ' + from);
          contents = contents.replaceAll(from, to);
        }
      }
      if (path.endsWith('Editor.tsx')) {
        if (!contents.includes("e.metaKey && e.key === 'f'")) throw Error('Windows-Suche prüfen');
        contents = contents.replace("e.metaKey && e.key === 'f'", "e.ctrlKey && e.key.toLowerCase() === 'f'")
          .replaceAll('⇧⌘', 'Ctrl+Shift+').replaceAll('⌘', 'Ctrl+');
      }
      return { contents: contents.replaceAll('Finder', 'Explorer'), loader: extname(path).slice(1) };
    });
  },
};

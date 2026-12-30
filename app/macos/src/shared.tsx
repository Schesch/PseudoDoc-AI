import { useState, useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Translate } from '../../pro/src/types';
import type { Data, Input } from './core';
export function AuthorLink({
  children = 'Dr. Alex Laimer',
  button = false,
}: {
  children?: ReactNode;
  button?: boolean;
}) {
  const [error, setError] = useState(false);
  return (
    <>
      <a
        href="https://alexlaimer.com/"
        className={button ? 'primary mx-author' : 'mx-author'}
        rel="noreferrer noopener"
        title="alexlaimer.com"
        onClick={(e) => {
          e.preventDefault();
          if (e.isTrusted)
            void call('homepage')
              .then(() => setError(false))
              .catch(() => setError(true));
        }}
      >
        {children}
      </a>
      {error && <span role="alert">alexlaimer.com</span>}
    </>
  );
}
export interface NativeJob {
  total?: number;
  id: string;
  action: 'custom' | 'quick' | 'alias' | 'redact' | 'text' | 'edit';
  error?: string;
  inputs: Input[];
}
export type NativeStatus = {
  store?: boolean;
  notifications: number;
  error?: boolean;
  data: Data;
  dir: string;
  size: number;
  destination: string;
  writable: boolean;
  login: boolean;
};
export type Summary = {
  count: number;
  folder: boolean;
  copied: boolean;
  cancel: boolean;
  total: number;
  errors: { name: string; error: string }[];
};
declare global {
  interface Window {
    mac: {
      call: (method: string, payload?: unknown) => Promise<unknown>;
      listen: (fn: (type: string, job: NativeJob | string) => void) => () => void;
    };
  }
}
export async function call<T = boolean>(operation: string, payload?: unknown): Promise<T> {
  const result = await window.mac.call(operation, payload);
  if (!result || (typeof result === 'object' && 'error' in result && result.error)) {
    if (result === false) return result as T;
    throw Error('write');
  }
  return result as T;
}
export function problem(code: string, t: Translate) {
  const messages: Record<string, string> = {
    busy: t(
      'Eine Verarbeitung läuft. Bitte danach erneut versuchen.',
      'Elaborazione in corso. Riprovare più tardi.',
      'Processing in progress. Try again shortly.',
    ),
    conflict: t(
      'Der Eintrag ist bereits in der Bibliothek.',
      'Voce già presente in biblioteca.',
      'Entry already in library.',
    ),
    count: t('Bitte 1 bis 20 Dateien auswählen.', 'Selezionare da 1 a 20 file.', 'Select 1–20 files.'),
    total: t('Insgesamt sind höchstens 40 MB möglich.', 'Massimo 40 MB in totale.', 'Maximum total size is 40 MB.'),
    size: t('Maximal 10 MB je Datei.', 'Massimo 10 MB per file.', 'Maximum 10 MB per file.'),
    pages: t(
      'Bitte die PDF auf höchstens 30 Seiten aufteilen.',
      'Dividere il PDF in gruppi di massimo 30 pagine.',
      'Split the PDF into at most 30 pages per file.',
    ),
    scan: t(
      'Keine sichere Textebene. Bitte eine durchsuchbare Fassung verwenden.',
      'Testo non disponibile. Usare un documento con testo ricercabile.',
      'No reliable text layer. Use a searchable document.',
    ),
    forms: t(
      'PDF-Formulare oder Anmerkungen zuerst entfernen.',
      'Rimuovere prima moduli e annotazioni PDF.',
      'Remove PDF forms and annotations first.',
    ),
    raster: t(
      'Für diese PDF ist die Bildausgabe erforderlich. Sie lässt sich hier aktivieren.',
      'Questo PDF richiede l’uscita come immagine. Puoi attivarla qui.',
      'This PDF requires image output. Enable it here.',
    ),
    model: t(
      'Erkennung nicht verfügbar. App neu starten und die lokale KI prüfen.',
      'Riconoscimento non disponibile. Riavviare e verificare la IA locale.',
      'Detection unavailable. Restart and check the local AI.',
    ),
    write: t(
      'Speichern fehlgeschlagen. Prüfen Sie Speicherplatz, Zugriffsrechte und Dateinamen.',
      'Salvataggio non riuscito. Verificare spazio, permessi e nome.',
      'Save failed. Check free space, permissions and file name.',
    ),
    archive: t(
      'Projektkopie ungültig oder zu groß. Passwort und Datei prüfen.',
      'Copia non valida o troppo grande. Verificare password e file.',
      'Invalid or oversized copy. Check password and file.',
    ),
    source: t(
      'Originalkopie fehlt oder wurde verändert. Dokument neu importieren.',
      'Originale mancante o modificato. Importare di nuovo.',
      'Missing or modified original. Import again.',
    ),
    missing: t(
      'Projektbibliothek fehlt. Bitte die Einstellungen aktualisieren.',
      'Biblioteca mancante. Aggiornare le impostazioni.',
      'Missing library. Update settings.',
    ),
    geometry: t(
      'Position nicht sicher bestimmbar. Bitte eine andere Vorlage verwenden.',
      'Posizione incerta. Usare un altro documento.',
      'Uncertain position. Use a different source.',
    ),
    'alias-fit': t(
      'Platzhalter passt nicht. Die betroffene Stelle schwärzen.',
      'Spazio insufficiente. Oscurare il testo.',
      'Placeholder does not fit. Redact the affected text.',
    ),
    disabled: t(
      'Dienste sind in den Einstellungen deaktiviert.',
      'Servizi disattivati nelle impostazioni.',
      'Services are disabled in settings.',
    ),
    cancel: t('Abgebrochen', 'Annullato', 'Cancelled'),
    unavailable: t(
      'Lokale Datei nicht lesbar. Bitte laden und Berechtigungen prüfen.',
      'File non leggibile. Scaricare e verificare i permessi.',
      'Cannot read the file. Download it locally and check permissions.',
    ),
    reference: t(
      'Bitte eine lokale Datei statt einer Verknüpfung wählen.',
      'Scegliere un file locale, non un collegamento.',
      'Choose a local file instead of a link.',
    ),
    resources: t(
      'Größen- oder Komplexitätsgrenze erreicht. Maximal 60.000 Zeichen je Dokument.',
      'Limite superato. Massimo 60.000 caratteri per documento.',
      'Complexity limit exceeded. Maximum 60,000 characters per document.',
    ),
    wordCopy: t(
      'Dieses Format bitte zuerst in Word als makrofreie DOCX-Kopie oder als PDF mit Text speichern.',
      'Salva prima una copia DOCX senza macro o un PDF con testo in Word.',
      'First use Word to save a macro-free DOCX copy or a searchable PDF.',
    ),
    docxUnsupported: t(
      'Dieses Word-Layout enthält nicht unterstützte Elemente. Speichern Sie eine Kopie als PDF mit Text und öffnen Sie diese.',
      'Questo layout Word contiene elementi non supportati. Salva una copia come PDF con testo e aprila.',
      'This Word layout includes unsupported elements. Save a copy as a searchable PDF and open it.',
    ),
    docxField: t(
      'Dynamische Word-Felder oder verknüpfte Steuerelemente in einer Kopie durch Text ersetzen.',
      'Sostituisci i campi dinamici e i controlli collegati con testo in una copia.',
      'Replace dynamic fields and linked controls with plain text in a copy.',
    ),
    revisions: t(
      'In einer Kopie die Word-Änderungen annehmen oder ablehnen und die Nachverfolgung beenden.',
      'In una copia accetta o rifiuta le revisioni e disattiva il rilevamento.',
      'Accept or reject revisions in a copy and turn off Track Changes.',
    ),
    docxExternal: t(
      'Verknüpfte Inhalte in eine lokale Word-Kopie einbetten.',
      'Incorpora i contenuti collegati in una copia locale.',
      'Embed linked content in a local copy.',
    ),
    docxMedia: t(
      'Bilder in einer Word-Kopie als PNG oder JPEG einfügen.',
      'Inserisci immagini PNG o JPEG in una copia.',
      'Insert images as PNG or JPEG in a copy.',
    ),
    docxGeometry: t(
      'Bildposition in Word prüfen oder eine Kopie als PDF mit Text speichern.',
      'Controlla la posizione delle immagini o salva un PDF con testo.',
      'Check image placement or save a searchable PDF.',
    ),
    docxInvalid: t(
      'Word-Datei nicht lesbar. In Word als neues DOCX speichern.',
      'File non leggibile. Salva una nuova copia DOCX in Word.',
      'Cannot read this file. Save a new DOCX copy in Word.',
    ),
    docxEncrypted: t(
      'Zuerst eine unverschlüsselte Word-Kopie erstellen.',
      'Crea una copia Word non cifrata.',
      'Create an unencrypted Word copy first.',
    ),
    active: t(
      'Aktive oder externe Inhalte entfernen.',
      'Rimuovere i contenuti attivi o esterni.',
      'Remove active or external content.',
    ),
    verify: t(
      'Ausgabekontrolle fehlgeschlagen. Die Datei wurde nicht freigegeben.',
      'Verifica fallita. File bloccato.',
      'Verification failed. Output blocked.',
    ),
  };
  return (
    messages[code] ??
    t(
      'Datei oder Struktur nicht unterstützt. Bitte eine vereinfachte Kopie verwenden.',
      'Struttura non supportata. Usare una copia semplificata.',
      'Unsupported structure. Use a simplified copy.',
    )
  );
}
export function Popup({
  title,
  t,
  close,
  children,
  wide = false,
}: {
  title: string;
  t: Translate;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'mac-dialog' + (wide ? ' large' : '')}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="mx-line">
          <h2>{title}</h2>
          <button className="icon-btn push" aria-label={t('Schließen', 'Chiudi', 'Close')} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function pick(accept: string, multiple = false) {
  return new Promise<File[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = accept;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}
export async function inputs(files: File[]) {
  if (files.length > 20) throw Error('count');
  if (files.reduce((n, f) => n + f.size, 0) > 40000000) throw Error('total');
  return Promise.all(
    files.map(async (f) => {
      try {
        return f.size > 10000000
          ? { name: f.name, error: 'size' }
          : { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
      } catch {
        return { name: f.name, error: 'unavailable' };
      }
    }),
  );
}

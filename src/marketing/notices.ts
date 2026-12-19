export const notices = {
  de: {
    privacy: [
      'Die App verarbeitet PDF und Word (.docx) ausschließlich lokal im Browser. Es existiert keine Dokument-Uploadroute. Nach Dateiannahme werden von der App keine Netzwerkanfragen ausgelöst, bis die Sitzung beendet wird.',
      'Dokumentbytes, Dateinamen, Text und Fundstellen werden nicht in Browser-Speichern, URLs oder Logs abgelegt. Modell-, OCR-, Schrift- und Appdateien dürfen im Cache liegen.',
      'Cloudflare liefert die Website und die Programmdateien aus und verarbeitet dabei Verbindungsdaten wie die IP-Adresse. Wir verwenden keine Analyse- oder Werbe-Tracker. Externe Kontaktseiten öffnen nur nach bewusstem Klick. Im Editor zuvor nach Beenden der Dokumentsitzung. Für diese externen Angebote gelten deren eigene Informationen.',
      'Beim Schließen werden Worker und Dokumentressourcen freigegeben. Das ist keine Garantie forensischer Speicherlöschung. Einstellungen des Betriebssystems, Gerätesicherungen und Dateisynchronisation liegen außerhalb der App.',
    ],
    licenses: [
      'Die PseudoDoc-Web-App baut auf dem bestehenden PseudoDoc-PDF-Kern auf und wird unter AGPL-3.0-or-later bereitgestellt. Copyright- und Lizenzhinweise bleiben erhalten.',
      'MuPDF bearbeitet die PDF, PDF.js prüft die Ausgabe unabhängig. GLiNER2.5 und lokale Regeln liefern Vorschläge. Tesseract verarbeitet gedruckte PDF-Scans. Word wird aus geprüftem Inhalt neu aufgebaut und mit eigener ZIP-Inventur, SAX-Auswertung und CRC-Prüfung unabhängig nachkontrolliert. Hubot Sans und Mona Sans werden lokal unter der SIL Open Font License ausgeliefert.',
    ],
  },
  it: {
    privacy: [
      'L’app elabora PDF e Word (.docx) in locale nel browser. Non esiste una funzione di caricamento dei documenti. Dall’accettazione del file fino alla chiusura della sessione l’app non avvia richieste di rete.',
      'Byte, nomi dei file, testo e occorrenze non sono salvati nella memoria persistente del browser, negli URL o nei log. App, OCR, caratteri e modelli possono restare in cache.',
      'Cloudflare distribuisce il sito e i file dell’app ed elabora dati di connessione come l’indirizzo IP. Non utilizziamo strumenti di tracciamento per analisi o pubblicità. Le pagine di contatto esterne si aprono solo con un clic consapevole, dopo la chiusura della sessione del documento nell’editor. Per i servizi esterni valgono le rispettive informazioni.',
      'La chiusura libera worker e risorse del documento, senza garantire una cancellazione forense della memoria. Impostazioni del sistema operativo, backup e sincronizzazione dei file restano fuori dall’app.',
    ],
    licenses: [
      'L’app web PseudoDoc si basa sul nucleo PDF di PseudoDoc ed è fornita con licenza AGPL-3.0-or-later. Le indicazioni di copyright e licenza sono mantenute.',
      'MuPDF modifica il PDF, PDF.js verifica l’output in modo indipendente. GLiNER2.5 e regole locali propongono le occorrenze. Tesseract elabora scansioni PDF stampate. Word viene ricostruito dai contenuti controllati e verificato con inventario ZIP separato, estrazione SAX e controllo CRC. Hubot Sans e Mona Sans sono distribuiti in locale con SIL Open Font License.',
    ],
  },
  en: {
    privacy: [
      'The app processes PDF and Word (.docx) locally in the browser. There is no document upload route. From file acceptance until the session ends, the app triggers no network requests.',
      'Document bytes, names, text and findings are not stored in browser storage, URLs or logs. Model, OCR, font and app files may be cached.',
      'Cloudflare serves the site and software and processes connection data such as your IP address. We use no analytics or advertising trackers. External contact pages open only on a deliberate click. In the editor, the document session must first end. Their own information applies to external services.',
      'Closing releases workers and document resources. This does not guarantee forensic memory erasure. Operating system settings, device backups and file synchronisation are outside the app.',
    ],
    licenses: [
      'The PseudoDoc web app builds on the existing PseudoDoc PDF core and is provided under AGPL-3.0-or-later. Copyright and licence notices are retained.',
      'MuPDF edits the PDF. PDF.js independently checks the output. GLiNER2.5 and local rules propose findings. Tesseract processes printed PDF scans. Word is rebuilt from reviewed content and independently checked with a separate ZIP inventory, SAX extraction and CRC validation. Hubot Sans and Mona Sans are served locally under the SIL Open Font License.',
    ],
  },
};

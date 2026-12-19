export const pages = {
  de: {
    pending:
      'Die Desktop-App ist in Entwicklung. Beide Versionen werden kostenlos zum Download bereitstehen.',
    disabled: 'Noch nicht verfügbar',
    mac: 'Für Macs mit Apple Silicon. Signatur und Notarisierung des Installationspakets stehen noch aus.',
    win: 'Für Windows 11 x64. Die Veröffentlichung im Microsoft Store steht noch aus.',
    caption: 'Mac-Editor mit einem fiktiven Angebot',
    release: 'Quellcode der Vorschau',
    install: 'Web-App installieren',
    installHelp: 'Öffnen Sie den Editor in Chrome oder Edge. Wählen Sie in der Adressleiste das Installationssymbol, falls verfügbar. PseudoDoc Web nutzt das Basismodell und speichert keine Projekte. Für eigene Dateien zuerst die lokalen Werkzeuge laden.',
    guide: [
      [
        'Im Browser starten',
        'Das Beispiel funktioniert mit einer vorbereiteten Analyse. Für eigene Dokumente lädt der Editor zuerst das Modell und die Werkzeuge. Die Modellgewichte umfassen rund 580 MB. Erst danach wird die Datei lokal geöffnet. Ein normales Browserprofil mit ausreichend freiem Speicher nutzen. Im privaten Modus kann die Einrichtung scheitern.',
      ],
      [
        'Dokument auswählen',
        'Der Browser unterstützt PDF bis 100 MB und 100 Seiten sowie geeignete DOCX bis 10 MB. Bei komplexen Word-Elementen oder unklaren Positionen kann die Verarbeitung stoppen. Die Strukturansicht zeigt keinen exakten Word-Umbruch.',
      ],
      [
        'Markierungen anpassen',
        'In der Prüfansicht lassen sich Fundstellen sichtbar lassen und fehlende Angaben per Suche oder Textauswahl ergänzen. In einer PDF können auch Flächen markiert werden.',
      ],
      [
        'Neue Datei speichern',
        'Die Auswahl wird aus einer neuen Datei entfernt. Scheitert die unabhängige technische Kontrolle, bleibt der Download gesperrt. Grafisch komplexe PDF-Seiten können ihre Durchsuchbarkeit verlieren.',
      ],
      [
        'Text für KI vorbereiten',
        'Wählen Sie im Browser „Für KI vorbereiten“. Die Vorschau ersetzt ausgewählte Angaben durch Platzhalter. Unter „Zuordnung anzeigen“ können Sie einzelne Angaben stattdessen schwärzen. „Text kopieren“ und „Als TXT speichern“ übernehmen nur den angezeigten Text. Die Liste zeigt die aktuellen Platzhalter. Ihre Nummern bleiben für dieses Dokument bis zum Schließen reserviert. Der PDF- und Word-Export schwärzt die Auswahl.',
      ],
      [
        'Pseudonymisieren auf dem Desktop',
        'Im Desktop-Editor das Profil „Pseudonymisieren“ wählen. Für gemeinsame Platzhalter zuerst ein Projekt anlegen. „Für KI vorbereiten“ zeigt den Text zum Kopieren. Das Einfügen und der Abgleich der Antwort mit dem Original erfolgen manuell.',
      ],
      [
        'Grenzen der Desktop-Vorabversionen',
        'Bis zu 20 Dokumente mit insgesamt 40 MB, pro Datei 10 MB und 60.000 Zeichen. PDF bis 30 Seiten. Zusätzlich zu DOCX werden geeignete DOTX und Word-XML bis 4 MB im Flat-OPC-Format unterstützt.',
      ],
    ],
    local:
      'Unter macOS und Windows speichert PseudoDoc Originalkopien, Bearbeitungen, Bibliotheken und Zuordnungen lokal im Benutzerprofil ohne zusätzliche App-Verschlüsselung. Die Daten können nach einer Deinstallation und in Backups erhalten bleiben. Sie lassen sich vor der Deinstallation in den Einstellungen löschen. Exporte, Dateinamen und die Zwischenablage können sensible Angaben enthalten. Das System kann die Zwischenablage synchronisieren.',
    open: 'Die Modellgewichte stehen unter Apache-2.0. Trainingsdaten und Trainingsverfahren bleiben intern. Das Foto und das persönliche Logo von Alex Laimer sind nur für diese Website freigegeben und von der Softwarelizenz ausgenommen.',
    job: 'Selbstständiger KI-Entwickler und Berater, verantwortlich für den Inhalt',
    vat: 'Mehrwertsteuernummer',
    address: 'Vergilstraße 49, 39012 Meran, Italien',
  },
  it: {
    pending: 'L’app desktop è in fase di sviluppo. Entrambe le versioni saranno scaricabili gratuitamente.',
    disabled: 'Non ancora disponibile',
    mac: 'Per Mac con chip Apple. Firma e autenticazione del pacchetto di installazione sono ancora in preparazione.',
    win: 'Per Windows 11 x64. La pubblicazione nel Microsoft Store è ancora in preparazione.',
    caption: 'Editor per Mac con un preventivo fittizio',
    release: 'Codice sorgente dell’anteprima',
    install: 'Installare l’app web',
    installHelp: 'Apri l’editor in Chrome o Edge. Se disponibile, seleziona l’icona di installazione nella barra degli indirizzi. PseudoDoc Web usa il modello di base e non salva progetti. Per i tuoi documenti scarica prima gli strumenti locali.',
    guide: [
      [
        'Avvio nel browser',
        'L’esempio usa un’analisi preparata in anticipo. Per i file personali, l’editor scarica prima il modello e gli strumenti. I pesi del modello occupano circa 580 MB. Solo dopo si apre il file in locale. Usare un profilo normale con spazio libero sufficiente. In modalità privata la configurazione può fallire.',
      ],
      [
        'Scelta del documento',
        'Il browser accetta PDF fino a 100 MB e 100 pagine e DOCX compatibili fino a 10 MB. Elementi Word complessi o posizioni incerte possono bloccare il processo. La vista strutturata non riproduce esattamente l’impaginazione di Word.',
      ],
      [
        'Modifica delle selezioni',
        'La vista di controllo permette di lasciare visibili alcuni dati o aggiungerne altri tramite ricerca o selezione. Nei PDF si possono selezionare anche aree.',
      ],
      [
        'Salvataggio',
        'I dati selezionati vengono rimossi da una nuova copia. Se la verifica tecnica indipendente fallisce, il download viene bloccato. Nelle pagine PDF complesse la ricerca testuale può andare persa.',
      ],
      [
        'Preparare il testo per l’IA',
        'Nell’editor web scegli «Prepara per IA». L’anteprima sostituisce i dati selezionati con segnaposto. In «Mostra corrispondenze» puoi oscurare singoli dati. La copia e il file TXT contengono solo il testo mostrato. L’elenco mostra i segnaposto attivi. I numeri restano riservati fino alla chiusura del documento. L’esportazione PDF e Word oscura i dati selezionati.',
      ],
      [
        'Pseudonimizzazione su desktop',
        'Scegliere il profilo di pseudonimizzazione. Creare prima un progetto per usare gli stessi segnaposto. La funzione per l’IA mostra il testo da copiare. Incollare e confrontare manualmente la risposta con l’originale.',
      ],
      [
        'Limiti delle versioni desktop preliminari',
        'Fino a 20 documenti per un totale di 40 MB, 10 MB e 60.000 caratteri per file. PDF fino a 30 pagine. Oltre ai DOCX sono supportati DOTX compatibili e Word XML in formato Flat OPC fino a 4 MB.',
      ],
    ],
    local:
      'Su macOS e Windows PseudoDoc conserva copie degli originali, modifiche, librerie e associazioni nel profilo locale senza ulteriore cifratura dell’app. I dati possono restare dopo la disinstallazione e nelle copie di backup. È possibile eliminarli nelle impostazioni prima di disinstallare l’app. File esportati, nomi dei file e appunti possono contenere dati sensibili. Il sistema può sincronizzare gli appunti.',
    open: 'I pesi del modello sono distribuiti con licenza Apache-2.0. I dati e la procedura di addestramento restano interni. La foto e il logo personale di Alex Laimer sono autorizzati solo per questo sito e sono esclusi dalla licenza software.',
    job: 'Sviluppatore e consulente IA indipendente, responsabile dei contenuti',
    vat: 'Partita IVA',
    address: 'Via Virgilio 49, 39012 Merano, Italia',
  },
  en: {
    pending: 'The desktop app is in development. Both versions will be free to download.',
    disabled: 'Not yet available',
    mac: 'For Macs with Apple silicon. The installer still requires signing and notarization.',
    win: 'For Windows 11 x64. The app has not yet been released in the Microsoft Store.',
    caption: 'Mac editor showing a fictional quotation',
    release: 'Preview source code',
    install: 'Install the web app',
    installHelp: 'Open the editor in Chrome or Edge. Select the install icon in the address bar if available. PseudoDoc Web uses the base model and does not save projects. Download the local tools before opening your own files.',
    guide: [
      [
        'Start in the browser',
        'The example uses a prepared analysis. For personal files the editor downloads the model and tools first. The model weights take about 580 MB. Only then does the editor open the file locally. Use a regular browser profile with enough storage. Setup may fail in private browsing mode.',
      ],
      [
        'Select a file',
        'The browser supports PDFs up to 100 MB and 100 pages and compatible DOCX files up to 10 MB. Complex Word elements or uncertain positions may stop processing. The structure view can differ from Word’s page layout.',
      ],
      [
        'Adjust suggestions',
        'Keep specific items visible or add others using search or text selection. In PDFs you can also mark areas.',
      ],
      [
        'Save a new file',
        'The selected content is removed from a new copy. If independent technical checks fail, the download is blocked. Visually complex PDF pages may lose text search.',
      ],
      [
        'Prepare text for AI',
        'Choose “Prepare for AI” in the browser editor. The preview replaces selected details with placeholders. Open “Show placeholder key” to redact individual details instead. Copy and TXT include only the displayed text. The key shows active placeholders. Their numbers stay reserved until you close the document. PDF and Word exports redact the selection.',
      ],
      [
        'Pseudonymise on desktop',
        'Choose the pseudonymisation profile. Create a project first to share placeholders across files. The AI preparation view shows the text to copy. Paste it manually and compare the response with the original.',
      ],
      [
        'Desktop preview limits',
        'Up to 20 files totalling 40 MB, 10 MB and 60,000 characters per file. PDFs up to 30 pages. Supported Word formats include DOCX, compatible DOTX and Flat OPC Word XML up to 4 MB.',
      ],
    ],
    local:
      'On macOS and Windows, PseudoDoc keeps copies of originals, edits, libraries and mappings in the local user profile without additional app encryption. Data can remain after uninstall and in backups. You can delete local projects in settings before uninstalling. Exports, filenames and clipboard content can contain sensitive data. Your system may sync the clipboard.',
    open: 'The weights are licensed under Apache-2.0. Training records and the training pipeline remain private. Alex Laimer’s photograph and personal logo are licensed for this site only and are excluded from the software license.',
    job: 'Independent AI developer and consultant responsible for content',
    vat: 'VAT number',
    address: 'Vergilstraße 49, 39012 Merano, Italy',
  },
};

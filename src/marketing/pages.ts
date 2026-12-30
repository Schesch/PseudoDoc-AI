export const pages = {
  de: {
    privacyDescription: 'Sie bearbeiten Ihre Dokumente direkt auf Ihrem Gerät. Beim Export erstellt PseudoDoc eine neue Datei. Ihr Original bleibt unverändert.',
    licenseDescription: 'Der Code für den Browser und beide Desktop-Vorabversionen steht auf GitHub unter AGPL-3.0-or-later. Auf Hugging Face finden Sie die regionalen Modellgewichte unter Apache-2.0 und ein Beispiel für die lokale Nutzung.',
    docsDescription: 'Automatisierte und lokale Schwärzung und Pseudonymisierung für Dokumente mit sensiblen Inhalten.',
    pending: "Die Desktop-App ist kostenlos und noch eine Vorschauversion. Testen Sie sie vorerst nur mit Beispieldokumenten.",
    disabled: 'Noch nicht verfügbar',
    mac: 'Für Macs mit Apple-Chip ab macOS 13. Die Freigabe des Downloads steht noch aus.',
    win: 'Den Link zum Microsoft Store für Windows 11 x64 finden Sie hier nach der Freigabe und dem Installationstest.',
    macHelp: 'Für Macs mit Apple-Chip ab macOS 13. Beenden Sie eine laufende Version. Öffnen Sie die DMG-Datei und ziehen Sie PseudoDoc in den Ordner „Programme“. Werfen Sie das Laufwerk aus und öffnen Sie die App aus „Programme“.',
    storeHelp: 'Für Windows 11 x64. Öffnen Sie den Microsoft Store und wählen Sie „Installieren“.',
    caption: 'Mac-Editor mit einem fiktiven Angebot',
    release: "Quellcode auf GitHub",
    install: "Als App installieren",
    installHelp: "Öffnen Sie die Browser-Version in Chrome oder Edge und wählen Sie in der Adressleiste das Installationssymbol, falls vorhanden. Die Browser-Version nutzt das Standardmodell und speichert keine Dokumente. Für eigene Dokumente lädt sie beim ersten Start rund 630 MB.",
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
      'PseudoDoc speichert Projekte mit Originalkopien, Bearbeitungen, Bibliotheken und Zuordnungen im lokalen Benutzerprofil. Die App verschlüsselt diese Daten nicht zusätzlich. Der Zugriff hängt von den Berechtigungen des Benutzerkontos ab. Sperren Sie Ihren Bildschirm, wenn Sie den Arbeitsplatz verlassen. Unter „Einstellungen → Alle lokalen Daten löschen“ können Sie die Daten jederzeit entfernen.',
    windowsPrivacy:
      'Die Store-App nutzt den lokalen Paketspeicher (LocalState). Updates erhalten die Daten. Eine normale Deinstallation über Windows löscht alle lokalen App-Daten. Sichern Sie benötigte Projekte und Bibliotheken vorher.',
    macPrivacy:
      '„Einstellungen → PseudoDoc deinstallieren“ entfernt die App samt lokalen Daten. Wenn Sie nur die App im Finder in den Papierkorb legen, bleiben die Daten erhalten.',
    external:
      'Ihre ursprünglichen Dateien, Exporte und Sicherungskopien müssen Sie separat löschen. Auch Dateinamen und die Zwischenablage können sensible Angaben enthalten. Das System kann die Zwischenablage synchronisieren.',
    open: 'Die Modellgewichte stehen unter Apache-2.0. Trainingsdaten und Trainingsverfahren bleiben intern. Das Foto und das persönliche Logo von Alex Laimer sind nur für diese Website freigegeben und von der Softwarelizenz ausgenommen.',
    job: 'Selbstständiger KI-Entwickler und Berater, verantwortlich für den Inhalt',
    vat: 'Mehrwertsteuernummer',
    address: 'Vergilstraße 49, 39012 Meran, Italien',
  },
  it: {
    privacyDescription: 'Lavori sul tuo dispositivo. Quando esporti il documento, PseudoDoc crea una copia e lascia intatto l’originale.',
    licenseDescription: 'Il codice dell’editor web e delle due anteprime desktop è su GitHub con licenza AGPL-3.0-or-later. Su Hugging Face trovi i pesi del modello regionale con licenza Apache-2.0 e un esempio per l’uso in locale.',
    docsDescription: 'Oscuramento e pseudonimizzazione automatici in locale per documenti con contenuti sensibili.',
    pending: "L’app desktop è gratuita ed è ancora un’anteprima. Per ora provala solo con documenti di esempio.",
    disabled: 'Non ancora disponibile',
    mac: 'Per Mac con chip Apple e macOS 13 o successivo. Il download è in attesa di approvazione.',
    win: 'Il link a Microsoft Store per Windows 11 x64 sarà disponibile qui dopo l’approvazione e la prova di installazione.',
    macHelp: 'Per Mac con chip Apple e macOS 13 o successivo. Chiudi PseudoDoc se è già in esecuzione. Apri il file DMG e trascina PseudoDoc nella cartella Applicazioni. Espelli l’immagine disco e apri l’app da Applicazioni.',
    storeHelp: 'Per Windows 11 x64. Apri Microsoft Store e seleziona Installa.',
    caption: 'Editor per Mac con un preventivo fittizio',
    release: "Codice sorgente su GitHub",
    install: "Installa come app",
    installHelp: "Apri la versione per browser in Chrome o Edge e, se disponibile, seleziona l’icona di installazione nella barra degli indirizzi. La versione per browser usa il modello standard e non salva documenti. Per i tuoi documenti scarica circa 630 MB al primo avvio.",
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
      'PseudoDoc salva progetti, copie degli originali, modifiche, librerie e associazioni nel profilo utente locale senza cifratura aggiuntiva. L’accesso dipende dai permessi dell’account. Blocca lo schermo quando ti allontani. Puoi rimuovere i dati in qualsiasi momento da Impostazioni → Elimina tutti i dati locali.',
    windowsPrivacy:
      'L’app dello Store usa la cartella locale del pacchetto (LocalState). Gli aggiornamenti conservano i dati. La normale disinstallazione da Windows elimina tutti i dati locali dell’app. Salva prima i progetti e le librerie che vuoi conservare.',
    macPrivacy:
      'Impostazioni → Disinstalla PseudoDoc rimuove l’app e i dati locali. Se sposti solo l’app nel Cestino dal Finder, i dati rimangono sul Mac.',
    external:
      'Devi eliminare separatamente i file originali, le esportazioni e le copie di backup. Anche i nomi dei file e gli appunti possono contenere dati sensibili. Il sistema può sincronizzare gli appunti.',
    open: 'I pesi del modello sono distribuiti con licenza Apache-2.0. I dati e la procedura di addestramento restano interni. La foto e il logo personale di Alex Laimer sono autorizzati solo per questo sito e sono esclusi dalla licenza software.',
    job: 'Sviluppatore e consulente IA indipendente, responsabile dei contenuti',
    vat: 'Partita IVA',
    address: 'Via Virgilio 49, 39012 Merano, Italia',
  },
  en: {
    privacyDescription: 'You work directly on your device. When you export, PseudoDoc saves a new copy and leaves your original untouched.',
    licenseDescription: 'The web editor and both desktop previews are on GitHub under AGPL-3.0-or-later. Hugging Face hosts the regional model weights under Apache-2.0 and an example you can run locally.',
    docsDescription: 'Automated, local redaction and pseudonymisation for documents with sensitive content.',
    pending: "The desktop app is free and still a preview. For now, please test it with sample documents only.",
    disabled: 'Not yet available',
    mac: 'For Macs with Apple silicon running macOS 13 or later. The download is awaiting approval.',
    win: 'The Microsoft Store link for Windows 11 x64 will appear here after approval and an installation test.',
    macHelp: 'For Macs with Apple silicon and macOS 13 or later. Quit PseudoDoc if it is running. Open the DMG file and drag PseudoDoc into Applications. Eject the disk image and open the app from Applications.',
    storeHelp: 'For Windows 11 x64. Open the Microsoft Store and select Install.',
    caption: 'Mac editor showing a fictional quotation',
    release: "Source code on GitHub",
    install: "Install as an app",
    installHelp: "Open the browser version in Chrome or Edge and select the install icon in the address bar, if available. The browser version uses the standard model and does not store documents. For your own documents, it downloads about 630 MB on first use.",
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
      'PseudoDoc saves projects, copies of originals, edits, libraries and mappings in your local user profile without additional app encryption. Access depends on your operating system account permissions. Lock your screen when you step away. You can clear the data at any time in Settings → Delete all local data.',
    windowsPrivacy:
      'The Store app uses local package storage (LocalState). Updates keep your data. A normal uninstall through Windows removes all local app data. Save any projects and libraries you need before uninstalling.',
    macPrivacy:
      'Settings → Uninstall PseudoDoc removes the app and its local data. Moving the app to the Trash in Finder leaves the data on your Mac.',
    external:
      'You must delete external originals, exports and backups separately. Filenames and clipboard contents may also contain sensitive information. Your system may sync the clipboard.',
    open: 'The weights are licensed under Apache-2.0. Training records and the training pipeline remain private. Alex Laimer’s photograph and personal logo are licensed for this site only and are excluded from the software license.',
    job: 'Independent AI developer and consultant responsible for content',
    vat: 'VAT number',
    address: 'Vergilstraße 49, 39012 Merano, Italy',
  },
};

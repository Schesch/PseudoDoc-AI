import type {Locale} from './editor';
const de={
 pageField:'Seitenzahl',totalField:'Seitenanzahl',annotation:'Diese Seite enthält eine sichtbare Anmerkung oder ein Formularfeld. Erstellen Sie eine flache Kopie, wenn diese Darstellung erhalten bleiben soll.',pdfGeometry:'Grafik, Seitengröße oder Platzierung lassen sich nicht sicher einzeln zuordnen.',graphics:'Bildbereiche',unclear:'Unklare Textstellen prüfen',visible:'Sichtbar',decidedHits:'Entschiedene Fundstellen anzeigen',finalReview:'Prüfen Sie den übrigen sichtbaren Inhalt vor dem Download.',graphic:'Bildbereich',open:'Offen',keep:'Beibehalten',remove:'Ganz schwärzen',partial:'Auswahl schwärzen',
 done:'Schließen',reset:'Auswahl zurücksetzen',unresolvedGraphics:'Für mindestens einen Bildbereich fehlt Ihre Entscheidung.',
 raster:'Als Bildseiten exportiert: {pages}. Layout und sichtbare Grafiken bleiben erhalten. Textsuche und Vorlesen entfallen hier. Textauswahlen schwärzen ganze erkannte Wörter.',
 runtimeLost:'Ein lokales Werkzeug wurde beendet. Bereiten Sie die Werkzeuge erneut vor und wählen Sie Ihre Datei danach aus.',restartTools:'Werkzeuge erneut vorbereiten',
 plus:'Vergrößern',minus:'Verkleinern',prepareDrop:'Bereiten Sie zuerst die Werkzeuge vor. Legen Sie die Datei danach erneut ab.',
 busyDrop:'Schließen Sie zuerst das aktuelle Dokument, um eine andere Datei zu öffnen.',dropNow:'Dokument hier loslassen',reviewText:'Fundstellen sind zum Schwärzen markiert. Sie können Ausnahmen wählen oder Stellen ergänzen.',
 docxGeometry:'Diese Bildplatzierung oder der Zuschnitt ist nicht eindeutig darstellbar. Vereinfachen Sie das Bild in einer Kopie in Word.',
 docxImageMemory:'Der verfügbare Arbeitsspeicher reicht für die Bildverarbeitung an dieser Platzierung nicht aus. Verkleinern Sie das Bild in einer Kopie.',docxEncrypted:'Das Word-Archiv ist verschlüsselt. Speichern Sie eine unverschlüsselte Kopie.',
 docxCompression:'Die ZIP-Kompression dieses Dokuments wird nicht unterstützt. Speichern Sie eine neue .docx in Word.',
 docxField:'Dieses Word-Feld oder Inhaltssteuerelement wird nicht unterstützt. Möglich sind Seitenzahl und Seitenanzahl in Kopf- und Fußzeilen.',
 docxMedia:'Das eingebettete Bild lässt sich nicht sicher als PNG oder JPEG lesen. Ersetzen Sie das Bild in einer Kopie.',
 docxExternal:'Eine externe Word-Ressource ist verknüpft. Betten Sie das Bild in einer Kopie ein.',
 pixelError:'Dieser Bereich konnte nicht zuverlässig angezeigt werden.',imageCount:'Bildbereiche offen',masked:'Teilweise geschwärzt'
};
const en:typeof de={
 pageField:'Page number',totalField:'Page count',annotation:'This page has a visible annotation or form field. Create a flattened copy to preserve its appearance.',pdfGeometry:'The graphics or page geometry cannot be reliably mapped to individual areas.',graphics:'Image areas',unclear:'Check uncertain text',visible:'Visible',decidedHits:'Show reviewed findings',finalReview:'Review the rest of the visible content before downloading.',graphic:'Image area',open:'Open',keep:'Keep',remove:'Redact entire area',partial:'Redact selection',
 done:'Close',reset:'Reset selection',unresolvedGraphics:'At least one image area still needs your decision.',
 raster:'Exported as image pages: {pages}. Layout and visible graphics are preserved. Search and screen-reader text are lost here. Text selections redact whole detected words.',
 runtimeLost:'A local tool stopped. Prepare the tools again, then choose your file.',restartTools:'Prepare tools again',
 plus:'Zoom in',minus:'Zoom out',prepareDrop:'Prepare the tools first, then drop the file again.',
 busyDrop:'Close the current document before opening another.',dropNow:'Drop document here',reviewText:'Findings are selected for redaction. You can keep occurrences or add marks.',
 docxGeometry:'This image placement or crop cannot be reliably displayed. Simplify the image in a copy in Word.',
 docxImageMemory:'There is insufficient working memory for the image at this placement. Reduce its size in a copy.',docxEncrypted:'This Word archive is encrypted. Save an unencrypted copy.',docxCompression:'This ZIP compression is unsupported. Save a new .docx in Word.',
 docxField:'This Word field or content control is unsupported. Page number and page count are supported in headers and footers.',
 docxMedia:'This embedded image cannot be safely read as PNG or JPEG. Replace it in a copy.',docxExternal:'Word links to an external resource. Embed the image in a copy.',
 pixelError:'This area could not be displayed reliably.',imageCount:'Image areas pending',masked:'Partially redacted'
};
const it:typeof de={
 pageField:'Numero di pagina',totalField:'Numero di pagine',annotation:'La pagina contiene un’annotazione visibile o un campo modulo. Crea una copia appiattita per conservarne l’aspetto.',pdfGeometry:'Non è possibile associare con sicurezza la grafica o la geometria della pagina alle singole aree.',graphics:'Aree immagine',unclear:'Controlla il testo incerto',visible:'Visibile',decidedHits:'Mostra i riscontri verificati',finalReview:'Controlla il contenuto visibile rimanente prima di scaricare.',graphic:'Area immagine',open:'Da controllare',keep:'Mantieni',remove:'Oscura tutta l’area',partial:'Oscura la selezione',
 done:'Chiudi',reset:'Azzera selezione',unresolvedGraphics:'Almeno un’area immagine richiede ancora una decisione.',
 raster:'Esportate come immagini le pagine {pages}. Impaginazione e grafica visibile vengono mantenute. Queste pagine perdono la ricerca e la lettura assistita. La selezione oscura parole intere.',
 runtimeLost:'Uno strumento locale si è arrestato. Prepara di nuovo gli strumenti, poi seleziona il file.',restartTools:'Prepara di nuovo gli strumenti',
 plus:'Ingrandisci',minus:'Riduci',prepareDrop:'Prepara prima gli strumenti, poi trascina di nuovo il file.',
 busyDrop:'Chiudi il documento corrente prima di aprirne un altro.',dropNow:'Rilascia qui il documento',reviewText:'I punti rilevati sono selezionati per l’oscuramento. Puoi mantenere singole occorrenze o aggiungere marcature.',
 docxGeometry:'Il posizionamento o il ritaglio di questa immagine è ambiguo. Semplifica l’immagine in una copia in Word.',
 docxImageMemory:'La memoria di lavoro disponibile non basta per elaborare questa immagine. Riducila in una copia.',docxEncrypted:'L’archivio Word è cifrato. Salva una copia senza cifratura.',docxCompression:'La compressione ZIP non è supportata. Salva una nuova copia .docx in Word.',
 docxField:'Campo o controllo contenuto Word non supportato. Sono ammessi il numero e il totale delle pagine nelle intestazioni e nei piè di pagina.',
 docxMedia:'Impossibile leggere in sicurezza l’immagine come PNG o JPEG. Sostituiscila in una copia.',docxExternal:'Word contiene un collegamento a una risorsa esterna. Incorpora l’immagine in una copia.',
 pixelError:'Impossibile visualizzare l’area in modo affidabile.',imageCount:'Aree immagine aperte',masked:'Oscurata in parte'
};
export const businessText:Record<Locale,typeof de>={de,it,en};

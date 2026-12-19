import { download } from './files';
import { desktop, SaveError } from './desktop';
import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronRight,
  ChevronLeft,
  CircleAlert,
  ClipboardCopy,
  FileCheck2,
  FileOutput,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { Dialog, exportedAt } from './ui';
import { aiText, visibleInAi, fileHits, fileText, openTips, residuals, restoreMarkers, sampleAnswer, tallies, type Residual } from './output';
import { hitsFor } from './recognition';
import { ResultPage } from './Sheet';
import { SEP, plural, quote, type Doc, type FileNames, type Hit, type Project, type Term, type Translate } from './types';
import { downloadName } from '../../../src/export/download-name';

export function Residuals({
  leaks,
  kept,
  t,
  show,
}: {
  leaks: Residual[];
  kept: Residual[];
  t: Translate;
  show?: (name: string) => void;
}) {
  return (
    <div className="release-block">
      <h3>{t('Was bleibt lesbar?', 'Cosa resta leggibile?', 'What remains visible?')}</h3>
      {leaks.length ? (
        <ul className="residuals warn">
          {leaks.map((r) => (
            <li key={r.name}>
              <CircleAlert />
              <span>
                <b>{quote(r.name, t)}</b> {t('noch', 'ancora', 'still')} {r.count}× {t('lesbar', 'leggibile', 'readable')}
                {r.owners.length > 1 || r.owners[0] !== r.name ? (
                  <small>
                    {t('gehört zu', /^[aeiou]/i.test(r.owners[0]!) ? 'appartiene ad' : 'appartiene a', 'belongs to')}{' '}
                    {r.owners.join(' ' + t('oder', 'o', 'or') + ' ')}
                  </small>
                ) : null}
              </span>
              {show && (
                <button className="link-button" onClick={() => show(r.name)}>
                  {t('Anzeigen', 'Mostra', 'Show')}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className={desktop ? "muted small" : "ok-line"}>
          {!desktop && <Check />}
          {t(
            'Keine weiteren bekannten Namen oder Varianten gefunden.',
            'Nessun nome o variante noto in chiaro.',
            'No known names or variants in plain text.',
          )}
        </p>
      )}
      {!!kept.length && (
        <p className="muted small">
          {t('Sichtbar', 'Visibili', 'Visible')}:{' '}
          {kept.map((r) => r.name + ' (' + r.count + '×)').join(SEP)}
        </p>
      )}
      <p className="muted small">
        {t(
          'Geprüft werden bekannte Namen, Varianten und Nachnamen. Die Erkennung kann Stellen übersehen.',
          'Vengono controllati nomi, varianti e cognomi noti. Il riconoscimento può non rilevare tutto.',
          'Known names, variants and surnames are checked. Recognition can miss passages.',
        )}
      </p>
    </div>
  );
}
const metaLabel = (k: string, t: Translate) =>
  ({
    author: t('Autor', 'autore', 'author'),
    wordMetadata: t('Word-Dokumenteigenschaften', 'proprietà del documento Word', 'Word document properties'),
    title: t('Titel', 'titolo', 'title'),
    subject: t('Betreff', 'oggetto', 'subject'),
    keywords: t('Stichwörter', 'parole chiave', 'keywords'),
    creator: t('Programm', 'programma', 'creator'),
    producer: t('PDF-Erzeuger', 'produttore PDF', 'PDF producer'),
    xmp: t('XMP-Metadaten', 'metadati XMP', 'XMP metadata'),
  })[k] ?? k;
export function FileRelease({
  doc,
  hits,
  p,
  t,
  enabled,
  reason,
  exportFile,
  setNames,
  show,
  close,
}: {
  doc: Doc;
  hits: Hit[];
  p: Project;
  t: Translate;
  enabled: boolean;
  reason: string;
  exportFile: () => void;
  setNames: (v: FileNames) => void;
  show: (name: string) => void;
  close: () => void;
}) {
  const [page, setPage] = useState(0);
  // Paket 3: Dialog, Vorschau, Ergebnis und Enddatei verwenden dieselben Treffer.
  const out = useMemo(() => fileHits(doc, hits, p), [doc, hits, p]);
  const output = useMemo(() => fileText(doc, out), [doc, out]);
  const { leaks, kept } = useMemo(() => residuals(output, out, p), [output, out, p]);
  const word = doc.format === 'DOCX';
  const sums = tallies(out);
  const names = doc.fileNames ?? 'redact';
  const meta = doc.sourceMeta ?? [];
  const areas = (doc.areas ?? []).length;
  return (
    <Dialog title={t('Datei weitergeben', 'Esporta file', 'Share file')} close={close} closeLabel={t('Schließen', 'Chiudi', 'Close')} wide>
      <div className="release-split">
        <div className="preview-pane">
          <div className="preview-head">
            <span>{t('Vorschau der Datei', 'Anteprima del file', 'File preview')}</span>
            {doc.pages.length > 1 && (
              <span className="pager">
                <button
                  className="icon-btn"
                  aria-label={t('Vorherige Seite', 'Pagina precedente', 'Previous page')}
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft />
                </button>
                {page + 1} / {doc.pages.length}
                <button
                  className="icon-btn"
                  aria-label={t('Nächste Seite', 'Pagina successiva', 'Next page')}
                  disabled={page + 1 >= doc.pages.length}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight />
                </button>
              </span>
            )}
          </div>
          <div className="preview-well" tabIndex={0} role="region" aria-label={t('Vorschau der Datei', 'Anteprima del file', 'File preview')}>
            <ResultPage doc={doc} page={page} hits={out} t={t} />
          </div>
        </div>
        <div className="release-side">
          <div className="format-pair">
            <span>{word ? 'Word (DOCX)' : 'PDF'}</span>
            <ArrowRight />
            <span className="out">{word ? 'Word (DOCX)' : 'PDF'}</span>
          </div>
          <div className="names-choice" role="radiogroup" aria-label={t('Namen in dieser Datei', 'Nomi in questo file', 'Names in this file')}>
            <span>{t('Namen in dieser Datei', 'Nomi in questo file', 'Names in this file')}</span>
            <div className="seg">
              {(
                [
                  ['redact', t('Schwärzen', 'Oscura', 'Redact')],
                  ['neutral', t('Neutrale Platzhalter', 'Segnaposto neutri', 'Neutral placeholders')],
                  ['role', t('Rollen-Platzhalter', 'Segnaposto per ruolo', 'Role placeholders')],
                ] as [FileNames, string][]
              ).map(([v, label]) => (
                <button key={v} role="radio" aria-checked={names === v} className={names === v ? 'active' : ''} onClick={() => setNames(v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="file-out">
            <FileOutput />
            {downloadName(doc.name, word ? 'docx' : 'pdf')}
          </p>
          <p className="muted small">
            {plural(sums.redact, t, ['geschwärzt', 'geschwärzt'], ['oscurato', 'oscurati'], ['redacted', 'redacted'])}
            {SEP}
            {sums.alias} {t('mit Platzhalter', 'con segnaposto', 'with placeholder')}
            {SEP}
            {plural(sums.keep, t, ['sichtbar', 'sichtbar'], ['risultato visibile', 'risultati visibili'], ['visible', 'visible'])}
            {areas ? SEP + plural(areas, t, ['Bereich', 'Bereiche'], ['area', 'aree'], ['area', 'areas']) : ''}
          </p>
          <Residuals leaks={leaks} kept={kept} t={t} show={show} />
          <div className="release-block">
            <h3>{t('Bereinigung', 'Pulizia', 'Clean-up')}</h3>
            {meta.length ? (
              <p className="muted small">
                {t('Bei der Ausgabe entfernt', 'Rimossi in fase di esportazione', 'Removed on export')}: {meta.map((k) => metaLabel(k, t)).join(SEP)}
              </p>
            ) : (
              <p className="muted small">
                {t(
                  'Die Datei wird aus den sichtbaren Inhalten neu aufgebaut. Metadaten und verborgene Inhalte des Originals werden nicht übernommen.',
                  'Il file viene ricostruito dai contenuti visibili. Metadati e contenuti nascosti dell’originale non vengono ripresi.',
                  'The file is rebuilt from visible content. Metadata and hidden content of the original are not carried over.',
                )}
              </p>
            )}
          </div>
          <div className="release-block">
            <h3>{t('Unabhängige Endprüfung', 'Verifica finale indipendente', 'Independent final check')}</h3>
            <p className="muted small">
              {t(
                'Nach dem Erstellen wird die fertige Datei erneut geöffnet und mit Ihrer Auswahl verglichen. Bei einer Abweichung entsteht kein Download.',
                'Il file finito viene riaperto e confrontato con la selezione. In caso di differenze non viene scaricato nulla.',
                'The finished file is reopened and compared with your selection. Any mismatch blocks the download.',
              )}
            </p>
            {doc.lastExport && (
              <p className="ok-line">
                <FileCheck2 />
                {t('Geprüft und exportiert', 'Verificato ed esportato', 'Verified and exported')} {exportedAt(doc.lastExport)}
              </p>
            )}
          </div>
        </div>
      </div>
      {!enabled && <p className="notice">{reason}</p>}
      <div className="dialog-actions">
        <button className="secondary" onClick={close}>
          {t('Schließen', 'Chiudi', 'Close')}
        </button>
        <button className="primary" disabled={!enabled} onClick={exportFile}>
          <ShieldCheck />
          {t('Prüfen und exportieren', 'Verifica ed esporta', 'Verify and export')}
        </button>
      </div>
    </Dialog>
  );
}
function useCopy(t: Translate) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const reset = () => { setCopied(false); setFailed(false); };
  async function copy(value: string) {
    reset();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  }
  const problem = failed && <p className="error" role="alert">{t(
    'Zwischenablage gesperrt. Markieren und kopieren Sie den Text direkt in der Vorschau.',
    'Appunti bloccati. Seleziona e copia il testo dall’anteprima.',
    'Clipboard unavailable. Select and copy the text in the preview.',
  )}</p>;
  return { copy, copied, reset, problem };
}
export function RestorePanel({
  p,
  t,
  office,
  language,
  source,
  others,
}: {
  p: Project;
  t: Translate;
  office: Term[];
  language: string;
  source?: string;
  others: Project[];
}) {
  const [input, setInput] = useState(''),
    [segments, setSegments] = useState<ReturnType<typeof restoreMarkers> | null>(null),
    [chosen, choose] = useState<Record<number, string>>({});
  const { copy, copied, reset, problem } = useCopy(t);
  const run = (text = input) => {
    setSegments(restoreMarkers(text, p, office, others));
    choose({});
    reset();
  };
  const tally = (k: string) => segments?.filter((s) => s.kind === k).length ?? 0;
  const open = segments?.filter((s, i) => s.kind === 'unknown' || ((s.kind === 'changed' || s.kind === 'ambiguous') && !chosen[i])).length ?? 0;
  const result = segments
    ?.map((s, i) =>
      s.kind === 'plain' ? s.text : s.kind === 'ok' ? s.name! : chosen[i] ? chosen[i] : s.text,
    )
    .join('');
  return (
    <div className="restore">
      <p className="muted small">
        {p.single
          ? t('Platzhalter dieses Dokuments', 'Segnaposto di questo documento', 'Placeholders of this document')
          : t('Platzhalter der Mappe', 'Segnaposto del fascicolo', 'Placeholders of the folder')}{' '}
        {quote(p.name, t)}
      </p>
      <p className="muted small">{t(
        'Verwenden Sie nur Antworten aus diesem Vorgang. In anderen Sitzungen können dieselben Kürzel für andere Personen stehen.',
        'Usa solo risposte relative a questa pratica. In altre sessioni gli stessi segnaposto possono riferirsi ad altre persone.',
        'Use answers from this matter only. The same labels can refer to other people in another session.',
      )}</p>
      <label>
        {t('KI-Antwort einfügen', 'Incolla la risposta dell’IA', 'Paste the AI answer')}
        <textarea
          rows={6}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setSegments(null);
          }}
          placeholder={t(
            'Antwort mit Platzhaltern wie [Mandantin A] hier einfügen …',
            'Incolla qui la risposta con segnaposto come [Mandante A] …',
            'Paste the answer with placeholders such as [Client A] …',
          )}
        />
      </label>
      <div className="button-row">
        {!desktop && source && (
          <button
            className="link-button"
            onClick={() => {
              const text = sampleAnswer(source, language);
              setInput(text);
              run(text);
            }}
          >
            {t('Beispielantwort einfügen', 'Inserisci risposta di esempio', 'Insert sample answer')}
          </button>
        )}
        <button className="primary" disabled={!input.trim()} onClick={() => run()}>
          <Undo2 />
          {t('Originalnamen einsetzen', 'Reinserisci i nomi', 'Restore names')}
        </button>
      </div>
      {segments && (
        <>
          <div className="marker-tally">
            <span className="ok">
              {tally('ok')} {t('erhalten', tally('ok') === 1 ? 'invariato' : 'invariati', 'kept')}
            </span>
            <span className="changed">
              {tally('changed')} {t('verändert', tally('changed') === 1 ? 'modificato' : 'modificati', 'changed')}
            </span>
            <span className="ambiguous">
              {tally('ambiguous')} {t('mehrdeutig', tally('ambiguous') === 1 ? 'ambiguo' : 'ambigui', 'ambiguous')}
            </span>
            <span className="unknown">
              {tally('unknown')} {t('unbekannt', tally('unknown') === 1 ? 'sconosciuto' : 'sconosciuti', 'unknown')}
            </span>
          </div>
          <div className="restored" tabIndex={0} role="region" aria-label={t('Text mit Originalnamen', 'Testo con i nomi', 'Text with names')}>
            {segments.map((s, i) =>
              s.kind === 'plain' ? (
                <span key={i}>{s.text}</span>
              ) : s.kind === 'ok' ? (
                <mark key={i} className="m-ok" title={s.text}>
                  {s.name}
                </mark>
              ) : s.kind === 'unknown' ? (
                <mark
                  key={i}
                  className="m-unknown"
                  title={t('Unbekannter Platzhalter, nicht ersetzt', 'Segnaposto sconosciuto', 'Unknown placeholder')}
                >
                  {s.text}
                </mark>
              ) : chosen[i] ? (
                <mark key={i} className="m-ok" title={s.text}>
                  {chosen[i]}
                </mark>
              ) : (
                <span key={i} className={'m-pick ' + (s.kind === 'changed' ? 'm-changed' : 'm-ambiguous')}>
                  <mark>{s.text}</mark>
                  {s.options!.map((o) => (
                    <button key={o.label} onClick={() => { reset(); choose({ ...chosen, [i]: o.name }); }}>
                      {o.name}
                      {o.where && (
                        <small>
                          {SEP}
                          {o.where}
                        </small>
                      )}
                    </button>
                  ))}
                </span>
              ),
            )}
          </div>
          <p className="muted small">
            {t(
              'Veränderte und mehrdeutige Platzhalter werden erst nach Ihrer Wahl ersetzt. Unbekannte bleiben stehen.',
              'I segnaposto modificati o ambigui vengono sostituiti solo dopo la scelta. Quelli sconosciuti restano.',
              'Changed and ambiguous placeholders are replaced only after you choose. Unknown ones stay.',
            )}
          </p>
          {problem}
          <div className="dialog-actions">
            <button className="secondary" onClick={() => void copy(result ?? '')}>
              {copied ? <Check /> : <ClipboardCopy />}
              {copied
                ? t('Kopiert', 'Copiato', 'Copied')
                : open
                  ? t('Kopieren', 'Copia', 'Copy') + ' (' + open + ' ' + t('offen', 'da decidere', 'open') + ')'
                  : t('Text mit Originalnamen kopieren', 'Copia testo con i nomi', 'Copy text with names')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
export function AiRelease({
  doc,
  hits,
  p,
  office,
  t,
  setDates,
  incomplete = false,
  show,
  close,
  others,
}: {
  doc: Doc;
  hits: Hit[];
  p: Project;
  office: Term[];
  t: Translate;
  setDates: (v: boolean) => void;
  incomplete?: boolean;
  show: (name: string) => void;
  close: () => void;
  others: Project[];
}) {
  const [step, go] = useState<'text' | 'back'>('text'),
    [task, setTask] = useState(''),
    [saving, setSaving] = useState(false),
    [saveFailed, setSaveFailed] = useState(false);
  const { copy, copied, reset, problem } = useCopy(t);
  const prompts = [
    ['', t('Nur Dokumenttext', 'Solo testo del documento', 'Document text only'), ''],
    ['summary', t('Sachverhalt zusammenfassen', 'Riassumi i fatti', 'Summarise the facts'),
      t('Fasse den Sachverhalt in fünf Stichpunkten zusammen. Trenne Tatsachen von offenen Fragen.',
        'Riassumi i fatti in cinque punti. Separa i fatti dalle questioni aperte.',
        'Summarise the facts in five bullets. Separate facts from open questions.')],
    ['deadlines', t('Termine und Pflichten auflisten', 'Elenca date e obblighi', 'List dates and obligations'),
      t('Liste die ausdrücklich genannten Termine, Pflichten und zuständigen Parteien mit der jeweiligen Textstelle auf.',
        'Elenca date, obblighi e parti responsabili indicati espressamente, citando ogni passaggio.',
        'List the dates, obligations and responsible parties explicitly mentioned. Quote the relevant passage for each.')],
    ['reply', t('Antwort entwerfen', 'Prepara una risposta', 'Draft a reply'),
      t('Entwirf eine sachliche Antwort auf das Schreiben. Kennzeichne fehlende Informationen als offene Fragen.',
        'Prepara una risposta formale alla lettera. Indica le informazioni mancanti come domande aperte.',
        'Draft a factual reply to the letter. Flag missing information as open questions.')],
  ] as const;
  const instruction = prompts.find(([key]) => key === task)![2];
  const text = useMemo(() => aiText(doc, hits, !!p.aiDates), [doc, hits, p.aiDates]);
  const { leaks, kept } = useMemo(() => residuals(text, hits, p), [text, hits, p]);
  const complete = instruction ? instruction + ' ' + t(
    'Übernimm alle Platzhalter in eckigen Klammern unverändert. Ergänze keine Fakten.',
    'Mantieni invariati tutti i segnaposto tra parentesi quadre. Non aggiungere fatti.',
    'Keep all square-bracketed placeholders unchanged. Do not invent facts.',
  ) + '\n\n' + text : text;
  async function saveText() {
    if (incomplete || saving) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const bytes = new TextEncoder().encode(complete);
      if (new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) !== complete) throw Error('encoding');
      await download(bytes, 'PseudoDoc.txt', 'text/plain;charset=utf-8');
    } catch (error) {
      setSaveFailed(!(error instanceof SaveError && error.message === 'cancelled'));
    } finally {
      setSaving(false);
    }
  }
  const parts = complete.split(/(\[[^[\]\n]{1,60}\])/u);
  const markers = parts.filter((x) => x.startsWith('[')).length;
  return (
    <Dialog title={t('Für KI vorbereiten', 'Prepara per l’IA', 'Prepare for AI')} close={close} closeLabel={t('Schließen', 'Chiudi', 'Close')} wide>
      <div className="tabs release-tabs">
        <button className={step === 'text' ? 'active' : ''} onClick={() => go('text')}>
          <Bot />
          {t('1 Text für KI', '1 Testo per l’IA', '1 Text for AI')}
        </button>
        <button className={step === 'back' ? 'active' : ''} onClick={() => go('back')}>
          <Undo2 />
          {t('2 Antwort zurückführen', '2 Reinserisci nella risposta', '2 Restore the answer')}
        </button>
      </div>
      {step === 'text' ? (
        <>
          {desktop && !doc.protectedExport && <p className="notice">
            {t('Nur extrahierter Text. Die Darstellung kann abweichen und auch überdeckten Text enthalten. Bilder werden nicht übernommen.',
              'Solo testo estratto. La resa può cambiare e includere testo coperto. Le immagini sono escluse.',
              'Extracted text only. It may differ from the original view and include obscured text. Images are excluded.')}
          </p>}
          {incomplete && (
            <p className="notice">
              {t(
                'Für diese Datei liegt keine vollständige Erkennung vor. Namen können unerkannt im Text stehen. Bitte vor dem Kopieren prüfen.',
                'Per questo file il riconoscimento non è completo. Alcuni nomi potrebbero restare in chiaro. Verifica prima di copiare.',
                'Recognition for this file is incomplete. Names may remain in plain text. Please review before copying.',
              )}
            </p>
          )}
          <div className="release-grid">
            <div>
              <pre
                key={task}
                className="ai-preview"
                tabIndex={0}
                aria-label={t('Text für KI', 'Testo per l’IA', 'Text for AI')}
              >
                {parts.map((x, i) =>
                  x.startsWith('[') ? (
                    <mark key={i}>{x}</mark>
                  ) : (
                    <span key={i}>{x}</span>
                  ),
                )}
              </pre>
            </div>
            <div>
              <div className="release-block">
                <label className="ai-task">
                  {t('Aufgabe für die KI', 'Compito per l’IA', 'AI task')}
                  <select value={task} onChange={(e) => { setTask(e.target.value); reset(); }}>
                    {prompts.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                <label className="switch-line">
                  <input type="checkbox" checked={!!p.aiDates} onChange={(e) => { reset(); setDates(e.target.checked); }} />
                  {p.single
                    ? t('Datumsangaben im KI-Text zeigen', 'Mostra le date nel testo IA', 'Show dates in AI text')
                    : t('Datumsangaben in KI-Texten dieser Mappe zeigen', 'Mostra le date nei testi IA del fascicolo', 'Show dates in AI text for this folder')}
                </label>
                <p className="muted small">
                  {plural(markers, t, ['Platzhalter', 'Platzhalter'], ['segnaposto', 'segnaposto'], ['placeholder', 'placeholders'])}
                  {SEP}
                  {plural(
                    hits.filter((h) => visibleInAi(h, p.aiDates)).length,
                    t,
                    ['Treffer sichtbar', 'Treffer sichtbar'],
                    ['risultato visibile', 'risultati visibili'],
                    ['visible match', 'visible matches'],
                  )}
                </p>
                <p className="muted small">
                  {t(
                    'Auch geschwärzte Stellen werden durch Platzhalter ersetzt. Kopieren Sie den Text in das KI-Werkzeug Ihrer Wahl. PseudoDoc sendet nichts an eine KI.',
                    'Anche le parti oscurate diventano segnaposto. Copia il testo nello strumento IA che preferisci. PseudoDoc non invia nulla all’IA.',
                    'Redacted passages also become placeholders. Copy the text into your chosen AI tool. PseudoDoc sends nothing to AI.',
                  )}
                </p>
              </div>
              {!incomplete && <Residuals leaks={leaks} kept={kept} t={t} show={show} />}
            </div>
          </div>
          {saveFailed && <p className="error" role="alert">{t('Text nicht gespeichert. Neuen Dateinamen wählen.', 'Testo non salvato. Scegli un nuovo nome.', 'Text not saved. Choose a new filename.')}</p>}
          {problem}
          <div className="dialog-actions">
            {desktop && <button className="secondary" disabled={incomplete || saving} onClick={() => void saveText()}>
              <FileOutput />{t('Als TXT speichern', 'Salva come TXT', 'Save as TXT')}
            </button>}
            <button disabled={incomplete} className={copied ? 'secondary' : 'primary'} onClick={() => void copy(complete)}>
              {copied ? <Check /> : <ClipboardCopy />}
              {copied ? t('Kopiert', 'Copiato', 'Copied') : t('Text kopieren', 'Copia testo', 'Copy text')}
            </button>
            <button className={copied ? 'primary' : 'secondary'} onClick={() => go('back')}>
              {t('Weiter zur Antwort', 'Avanti alla risposta', 'Continue to answer')}
              <ArrowRight />
            </button>
          </div>
        </>
      ) : (
        <RestorePanel p={p} t={t} office={office} language={doc.language} source={text} others={others} />
      )}
    </Dialog>
  );
}
/** Paket 6: Übersicht vor der Stapelweitergabe. Keine Häkchen, keine Zusatzbestätigung. */
export function BatchDialog({
  p,
  docs,
  office,
  t,
  results,
  setNames,
  open,
  run,
  close,
}: {
  p: Project;
  docs: Doc[];
  office: Term[];
  t: Translate;
  results: Record<string, string> | null;
  setNames: (doc: Doc, v: FileNames) => void;
  open: (doc: Doc) => void;
  run: () => void;
  close: () => void;
}) {
  const rows = docs.map((d) => {
    const hits = hitsFor(d, p, office),
      out = fileHits(d, hits, p);
    return {
      d,
      leaks: residuals(fileText(d, out), out, p).leaks.reduce((n, r) => n + r.count, 0),
      tips: openTips(d, hits, p, office).length,
    };
  });
  return (
    <Dialog title={t('Mehrere Dateien weitergeben', 'Esporta più file', 'Share several files')} close={close} closeLabel={t('Schließen', 'Chiudi', 'Close')} wide>
      <div className="batch-table" role="table">
        <div className="batch-row head" role="row">
          <span>{t('Dokument', 'Documento', 'Document')}</span>
          <span>{t('Restwerte', 'Valori residui', 'Residual values')}</span>
          <span>{t('Vorschläge', 'Suggerimenti', 'Suggestions')}</span>
          <span>{t('Namen', 'Nomi', 'Names')}</span>
          <span />
        </div>
        {rows.map(({ d, leaks, tips }) => (
          <div className="batch-row" role="row" key={d.id}>
            <b>{d.name}</b>
            <span className={leaks ? 'warn-text' : ''}>{leaks}</span>
            <span className={tips ? 'warn-text' : ''}>{tips}</span>
            <select
              aria-label={t('Namen in dieser Datei', 'Nomi in questo file', 'Names in this file') + ' ' + d.name}
              value={d.fileNames ?? 'redact'}
              disabled={!!results}
              onChange={(e) => setNames(d, e.target.value as FileNames)}
            >
              <option value="redact">{t('Schwärzen', 'Oscura', 'Redact')}</option>
              <option value="neutral">{t('Neutrale Platzhalter', 'Segnaposto neutri', 'Neutral placeholders')}</option>
              <option value="role">{t('Rollen-Platzhalter', 'Segnaposto per ruolo', 'Role placeholders')}</option>
            </select>
            {results ? (
              <span className={'batch-result ' + (results[d.id] === 'ok' ? 'ok' : 'fail')}>
                {results[d.id] === 'ok' ? t('exportiert', 'esportato', 'exported') : results[d.id]}
              </span>
            ) : (
              <button className="link-button" onClick={() => open(d)}>
                {t('Öffnen', 'Apri', 'Open')}
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">
        {t(
          'Jede Datei wird einzeln erstellt und unabhängig geprüft. Schlägt eine Prüfung fehl, entsteht für diese Datei kein Download; die übrigen laufen weiter.',
          'Ogni file viene creato e verificato singolarmente. Se una verifica fallisce, per quel file non viene scaricato nulla; gli altri proseguono.',
          'Each file is created and verified individually. If a check fails, that file is not downloaded; the others continue.',
        )}
      </p>
      <div className="dialog-actions">
        <button className="secondary" onClick={close}>
          {t('Schließen', 'Chiudi', 'Close')}
        </button>
        {!results && (
          <button className="primary" onClick={run} disabled={!docs.length}>
            <ShieldCheck />
            {t(
              docs.length === 1 ? '1 Datei prüfen und exportieren' : docs.length + ' Dateien prüfen und exportieren',
              'Verifica ed esporta ' + docs.length + ' file',
              docs.length === 1 ? 'Verify and export 1 file' : 'Verify and export ' + docs.length + ' files',
            )}
          </button>
        )}
      </div>
    </Dialog>
  );
}

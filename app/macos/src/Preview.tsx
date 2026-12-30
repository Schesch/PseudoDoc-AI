import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Minus, Plus } from 'lucide-react';
import { downloadName } from '../../../src/export/download-name';
import { download } from '../../pro/src/files';
import { type Translate } from '../../pro/src/types';
import { countBy, description, effective, modes, reason, textFor, type Entry, type Span } from './core';
import { produce } from './output';
import { Pages } from './Paper';
import { Popup, problem } from './shared';
export const width = (d: Entry) => Math.max(...d.pages.map((pg) => pg.geometry?.width ?? 595));
export function Zoom({
  zoom,
  set,
  d,
  t,
  box,
}: {
  zoom: number;
  set: (v: number) => void;
  d: Entry;
  t: Translate;
  box: React.RefObject<HTMLElement | null>;
}) {
  const change = (x: number) => set(Math.min(4, Math.max(0.25, x)));
  const [open, toggle] = useState(false);
  const fit = (all: boolean) => {
    const el = box.current;
    if (el)
      change(
        Math.min(
          (el.clientWidth - 68) / width(d),
          all ? (el.clientHeight - 42) / Math.max(...d.pages.map((p) => p.geometry?.height ?? 750)) : 4,
        ),
      );
    toggle(false);
  };
  return (
    <div className="mx-zoom">
      <button title={t('Verkleinern', 'Riduci', 'Zoom out')} onClick={() => change(zoom - 0.1)}>
        <Minus />
      </button>
      <button onClick={() => toggle(!open)}>{Math.round(zoom * 100)} %</button>
      <button title={t('Vergrößern', 'Ingrandisci', 'Zoom in')} onClick={() => change(zoom + 0.1)}>
        <Plus />
      </button>
      {open && (
        <div className="mx-drop">
          <button onClick={() => fit(false)}>{t('Seitenbreite', 'Larghezza pagina', 'Page width')}</button>
          <button onClick={() => fit(true)}>{t('Ganze Seite', 'Pagina intera', 'Whole page')}</button>
          {[0.25, 0.5, 1, 1.5, 2, 3, 4].map((v) => (
            <button
              key={v}
              onClick={() => {
                change(v);
                toggle(false);
              }}
            >
              {v * 100} %
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function AI({ d, t, close }: { d: Entry; t: Translate; close: () => void }) {
  const [done, set] = useState(false),
    [error, fail] = useState('');
  let text = '',
    blocked = '';
  try {
    text = textFor(d, t);
  } catch (e) {
    blocked = problem(reason(e), t);
  }
  return (
    <Popup wide t={t} close={close} title={t('Für KI vorbereiten', 'Prepara per IA', 'Prepare for AI')}>
      {(!text || d.images || d.pages.some((p) => p.geometry && !p.vector)) && (
        <p className="mx-note">
          {t(
            'Bilder und grafische Inhalte sind nicht im Text enthalten.',
            'Immagini e grafica non sono incluse nel testo.',
            'Images and graphics are not included in the text.',
          )}
        </p>
      )}
      {blocked && <p role="alert">{blocked}</p>}
      <pre className="ai-preview">{text}</pre>
      {error && <p role="alert">{error}</p>}
      <div className="mx-line">
        <button
          className="secondary push"
          disabled={!text}
          onClick={() =>
            download(new TextEncoder().encode(text), 'PseudoDoc.txt', 'text/plain').catch((e) => {
              if (e.message !== 'cancelled') fail(problem('write', t));
            })
          }
        >
          <Download />
          {t('Als TXT speichern', 'Salva come TXT', 'Save as TXT')}
        </button>
        <button
          disabled={!text}
          className="primary"
          onClick={() =>
            navigator.clipboard
              .writeText(text)
              .then(() => set(true))
              .catch(() => fail(problem('write', t)))
          }
        >
          {done ? <Check /> : <Copy />}
          {done ? t('Kopiert', 'Copiato', 'Copied') : t('Text kopieren', 'Copia testo', 'Copy text')}
        </button>
      </div>
    </Popup>
  );
}
export function Export({
  d,
  t,
  close,
  saved,
  jump,
  initial = true,
  prepared,
  preview,
}: {
  d: Entry;
  t: Translate;
  close: () => void;
  saved: (b: Uint8Array) => void;
  jump?: (s: Span) => void;
  initial?: boolean;
  prepared?: Uint8Array;
  preview?: { entry: Entry; bytes: Uint8Array };
}) {
  const [raster, enable] = useState(initial),
    [original, show] = useState(false),
    [zoom, setZoom] = useState(1),
    [error, fail] = useState(''),
    [writeError, warn] = useState(''),
    [busy, lock] = useState(false);
  const [out, set] = useState<{ doc: Entry; bytes: Uint8Array }>(),
    ref = useRef<HTMLDivElement>(null);
  const complex = d.format === 'PDF' && d.pages.some((pg) => !pg.vector),
    hits = effective(d);
  const file = downloadName(d.name, d.format === 'PDF' ? 'pdf' : 'docx');
  const bytes = out?.doc === d ? out.bytes : null;
  useEffect(() => {
    let active = true;
    set(undefined);
    fail('');
    if (complex && !raster) return;
    // Exakt den schon geprüften Stand der Ergebnisansicht verwenden. Jede
    // Bearbeitung ersetzt das Entry-Objekt und verlangt eine neue Endprüfung.
    const verified = prepared ?? (preview?.entry === d ? preview.bytes : undefined);
    (verified ? Promise.resolve(verified) : produce(d, raster))
      .then((bytes) => {
        if (active) set({ doc: d, bytes });
      })
      .catch((e) => {
        if (active) fail(reason(e));
      });
    return () => {
      active = false;
    };
  }, [d, raster, prepared, preview, complex]);
  useEffect(() => {
    if (ref.current) setZoom(Math.max(0.25, Math.min(1.45, (ref.current.clientWidth - 68) / width(d))));
  }, [d.id]);
  const save = async () => {
    if (!bytes || busy || error) return;
    lock(true);
    try {
      if (!prepared) await download(bytes, file, 'application/octet-stream');
      saved(bytes);
    } catch (e) {
      if (reason(e) !== 'cancelled') warn(problem('write', t));
    } finally {
      lock(false);
    }
  };
  return (
    <Popup
      wide
      title={t('Exportieren', 'Esporta', 'Export')}
      t={t}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="mx-export">
        <div className="mx-stage">
          <div className="mx-line">
            <div className="seg">
              <button className={original ? 'active' : ''} onClick={() => show(true)}>
                {t('Original', 'Originale', 'Original')}
              </button>
              <button className={!original ? 'active' : ''} onClick={() => show(false)}>
                {t('Ergebnis', 'Risultato', 'Result')}
              </button>
            </div>
            <Zoom d={d} zoom={zoom} set={setZoom} t={t} box={ref} />
          </div>
          <div className="mx-sheets" ref={ref}>
            {original || bytes ? (
              <Pages d={d} zoom={zoom} bytes={original ? d.raw : bytes!} t={t} error={fail} />
            ) : error ? null : (
              <p className="mx-card">
                {complex && !raster
                  ? problem('raster', t)
                  : t(
                      'Enddatei wird erstellt und geprüft …',
                      'Creazione e verifica …',
                      'Generating and checking output…',
                    )}
              </p>
            )}
          </div>
        </div>
        <aside className="stack">
          <b>{file}</b>
          <small>
            {d.format} · {d.pages.length}{' '}
            {d.format === 'PDF'
              ? t('Seiten', 'pagine', 'pages')
              : t(
                  'Bereiche · Word kann anders umbrechen',
                  'sezioni · Impaginazione indicativa',
                  'sections · Word may reflow',
                )}
          </small>
          {complex && (
            <label className="mx-setting">
              <input
                type="checkbox"
                checked={raster}
                disabled={!!prepared}
                onChange={(e) => {
                  set(undefined);
                  enable(e.target.checked);
                }}
              />
              <span>
                {t(
                  'Bildausgabe ohne Textsuche',
                  'Immagine senza ricerca testo',
                  'Image output without text search',
                )}
              </span>
            </label>
          )}
          {modes.map((m) => (
            <div key={m} className="mx-line">
              {description(m, t)}
              <b className="push">{countBy(hits, m)}</b>
            </div>
          ))}
          {!!hits.some((h) => h.mode === 'keep') && (
            <details>
              <summary>{t('Sichtbare Stellen', 'Parti visibili', 'Visible items')}</summary>
              {hits
                .filter((h) => h.mode === 'keep')
                .map((h) => (
                  <button className="subtle" key={h.key} onClick={() => jump?.(h)} disabled={!jump}>
                    {h.text}
                  </button>
                ))}
            </details>
          )}
          <div style={{ flex: 1 }} />
          {(writeError || error) && <p role="alert">{writeError || problem(error, t)}</p>}
          {bytes && !error && (
            <small className="mx-green">
              <Check />
              {t('Ausgabe technisch geprüft', 'Verifica tecnica completata', 'Output verified')}
            </small>
          )}
          <button className="primary" disabled={!bytes || !!error || busy} onClick={save}>
            <Download />
            {t('Datei speichern', 'Salva file', 'Save file')}
          </button>
          <button className="secondary" disabled={busy} onClick={close}>
            {prepared
              ? t('Abbrechen', 'Annulla', 'Cancel')
              : t('Zurück zum Editor', 'Torna all’editor', 'Back to editor')}
          </button>
        </aside>
      </div>
    </Popup>
  );
}

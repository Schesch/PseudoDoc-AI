import { useMemo, useRef, useState } from 'react';
import { Copy, Download, Sparkles, X } from 'lucide-react';
import type { Locale } from '../i18n/editor';
import type { PdfDocument } from '../pdf/engine';
import { canExport, type State } from './state';
import { newTextKey, checkedTextBytes, prepareText, textWithMasks, type PreparedText } from './prepare-text';

const messages = {
  de: {
    prepareShort: "Für KI",
    blockHint: "█ = geschwärzt, zum Beispiel Text in Bildern.",
    save: 'Als TXT speichern',
    title: 'Für KI vorbereiten',
    alias: 'Pseudonymisieren',
    redact: 'Schwärzen',
    copy: 'Text kopieren',
    close: 'Schließen',
    copied: 'Text kopiert',
    failed: 'Die Textausgabe ist fehlgeschlagen.',
    blocked: 'Die Auswahl lässt sich nicht sicher in Text übertragen. Die Textkopie bleibt gesperrt.',
    hint: 'Kopie und TXT enthalten nur den angezeigten Text. Bilder und Zuordnungen bleiben hier. Sichtbar gelassene Angaben und der Kontext können Personen erkennbar machen.',
    mapping: 'Zuordnung anzeigen',
  },
  it: {
    prepareShort: "Per l’IA",
    blockHint: "█ = oscurato, per esempio testo nelle immagini.",
    save: 'Salva come TXT',
    title: 'Prepara per IA',
    alias: 'Pseudonimizza',
    redact: 'Oscura',
    copy: 'Copia testo',
    close: 'Chiudi',
    copied: 'Testo copiato',
    failed: 'Esportazione del testo non riuscita.',
    blocked: 'La selezione non può essere trasferita al testo in modo sicuro. La copia è bloccata.',
    hint: 'La copia e il file TXT contengono solo il testo mostrato. Le immagini e le corrispondenze restano qui. I dati visibili e il contesto possono rendere riconoscibili le persone.',
    mapping: 'Mostra corrispondenze',
  },
  en: {
    prepareShort: "For AI",
    blockHint: "█ = redacted, for example text in images.",
    save: 'Save as TXT',
    title: 'Prepare for AI',
    alias: 'Pseudonymise',
    redact: 'Redact',
    copy: 'Copy text',
    close: 'Close',
    copied: 'Text copied',
    failed: 'Could not export the text.',
    blocked: 'The selection cannot be applied safely to plain text. Copying is disabled.',
    hint: 'The copy and TXT file contain only the text shown. Images and the key stay here. Visible details and context may still identify people.',
    mapping: 'Show placeholder key',
  },
};

export function PrepareDialog({
  state,
  textAt,
  pdf,
  locale,
}: {
  state: State;
  textAt: (page: number) => string;
  pdf: PdfDocument | null;
  locale: Locale;
}) {
  const c = messages[locale],
    modal = useRef<HTMLDialogElement>(null);
  const keyring = useMemo(newTextKey, [state.pageSupport]);
  const [preview, setPreview] = useState<PreparedText | null>(null);
  const [alias, setAlias] = useState(true);
  const [status, setStatus] = useState<'copied' | 'failed' | null>(null);
  const [black, setBlack] = useState(new Set<string>());
  const text = preview ? textWithMasks(preview, black, !alias) : '';
  function show() {
    setStatus(null);
    try {
      setPreview(prepareText(state, textAt, pdf, locale, keyring));
    } catch {
      setPreview(null);
    }
  }
  async function deliver(save: boolean) {
    if (!preview || !canExport(state)) return;
    try {
      const bytes = checkedTextBytes(text);
      if (save) {
        const url = URL.createObjectURL(new Blob([bytes], { type: 'text/plain;charset=utf-8' }));
        try {
          const link = document.createElement('a');
          link.href = url;
          link.download = 'PseudoDoc.txt';
          link.click();
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      } else {
        await navigator.clipboard.writeText(text);
        setStatus('copied');
      }
    } catch {
      setStatus('failed');
    }
  }
  return (
    <>
      <button
        className="prepare-text"
        disabled={!canExport(state) || !state.hits.some((h) => h.accepted)}
        aria-label={c.title}
        title={c.title}
        onClick={() => {
          show();
          modal.current!.showModal();
        }}
      >
        <Sparkles size={17} />
        <span className="prepare-full">{c.title}</span>
        <span className="prepare-short">{c.prepareShort}</span>
      </button>
      <dialog
        ref={modal}
        className="prepare-dialog"
        aria-labelledby="prepare-title"
        onClose={() => {
          setPreview(null);
          setStatus(null);
        }}
      >
        <header>
          <h2 id="prepare-title">{c.title}</h2>
          <button aria-label={c.close} onClick={() => modal.current!.close()}>
            <X size={18} />
          </button>
        </header>
        {preview ? (
          <>
            <div className="segmented">
              <button
                aria-pressed={alias}
                onClick={() => {
                  setAlias(true);
                  setStatus(null);
                }}
              >
                {c.alias}
              </button>
              <button
                aria-pressed={!alias}
                onClick={() => {
                  setAlias(false);
                  setStatus(null);
                }}
              >
                {c.redact}
              </button>
            </div>
            <pre tabIndex={0}>{text}</pre>
            {alias && text.includes('█') && <p>{c.blockHint}</p>}
            {alias && !!preview.mapping.size && (
              <details>
                <summary>{c.mapping}</summary>
                <dl>
                  {Array.from(preview.mapping, ([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>
                        {value}
                        <label>
                          <input
                            type="checkbox"
                            aria-label={c.redact + ' ' + key}
                            checked={black.has(key)}
                            onChange={(event) => {
                              const next = new Set(black);
                              if (event.target.checked) next.add(key);
                              else next.delete(key);
                              setBlack(next);
                              setStatus(null);
                            }}
                          />{' '}
                          {c.redact}
                        </label>
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            <p>{c.hint}</p>
            <div className="copy-actions">
              <button onClick={() => void deliver(true)}>
                <Download size={17} />
                {c.save}
              </button>
              <button className="button primary" onClick={() => void deliver(false)}>
                <Copy size={17} />
                {c.copy}
              </button>
              <span role="status">{status && c[status]}</span>
            </div>
          </>
        ) : (
          <p role="alert">{c.blocked}</p>
        )}
      </dialog>
    </>
  );
}

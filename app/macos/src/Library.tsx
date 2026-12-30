import { useState } from 'react';
import { Plus, Trash2, Upload, Download } from 'lucide-react';
import { categories, categoryName, normalize, uuid, type Term, type Translate } from '../../pro/src/types';
import { readTerms, seal, unseal } from '../../pro/src/vault';
import { download } from '../../pro/src/files';
import { description, modes, type Folder } from './core';
import { example, preview, readTable, tableFile, type Diff } from './table';
import { pick, Popup, problem } from './shared';
export function Library({
  office,
  projects,
  t,
  commit,
}: {
  office: Term[];
  projects: Folder[];
  t: Translate;
  commit: (id: string, terms: Term[]) => void;
}) {
  const [id, choose] = useState(''),
    [q, query] = useState(''),
    [marks, select] = useState<string[]>([]),
    [dialog, setDialog] = useState(''),
    [err, error] = useState(''),
    [rows, show] = useState<Diff[]>([]),
    [file, setFile] = useState<File>(),
    [picked, setPicked] = useState<number[]>([]);
  const p = projects.find((x) => x.id === id),
    terms = p?.terms ?? office;
  const scope = p?.name ?? t('Globale Bibliothek', 'Biblioteca globale', 'Global library');
  const change = (next: Term[]) => {
    commit(id, next);
    error('');
  };
  const close = () => {
    setDialog('');
    error('');
    show([]);
    setPicked([]);
    setFile(undefined);
  };
  const fail = () =>
    error(
      t(
        'Datei, Inhalt oder Kennwort prüfen. Maximal 1.000 Zeilen.',
        'Controllare file, contenuto o password. Massimo 1.000 righe.',
        'Check file, content or password. Up to 1,000 rows.',
      ),
    );
  const review = (list: Diff[]) => {
    show(list);
    setPicked(list.filter((v) => v.status === 'ok').map((v) => v.line));
    setDialog('preview');
  };
  const load = async () => {
    const [f] = await pick('.xlsx,.csv,.pdlibrary');
    if (!f) return;
    try {
      if (/\.pdlibrary$/i.test(f.name)) {
        setFile(f);
        setDialog('unlock');
        return;
      }
      review(await readTable(f, terms));
    } catch {
      fail();
    }
  };
  const write = async (format: 'csv' | 'xlsx') => {
    try {
      await download(
        tableFile(dialog === 'template' ? example : terms, format, t),
        'PseudoDoc-' + dialog + '.' + format,
        'application/octet-stream',
      );
      close();
    } catch (e) {
      if ((e as Error).message !== 'cancelled') error(problem('write', t));
    }
  };
  const title =
    dialog === 'template'
      ? t('Vorlage herunterladen', 'Scarica modello', 'Download template')
      : dialog === 'preview'
        ? t('Importvorschau', 'Anteprima importazione', 'Import preview')
        : dialog === 'unlock'
          ? t('Bibliothek öffnen', 'Apri biblioteca', 'Open library')
          : t('Bibliothek exportieren', 'Esporta biblioteca', 'Export library');
  const value = t('Wert', 'Valore', 'Value'),
    cat = t('Kategorie', 'Categoria', 'Category'),
    mode = t('Behandlung', 'Trattamento', 'Treatment');
  const status = {
    ok: t('Neu', 'Nuovo', 'New'),
    duplicate: t('Duplikat', 'Duplicato', 'Duplicate'),
    conflict: t('Konflikt', 'Conflitto', 'Conflict'),
    invalid: t('Fehler', 'Errore', 'Error'),
  };
  const [draft, setDraft] = useState(
    office.some((term) => normalize(term.name) === 'alperia') ? '' : 'Alperia',
  );
  const replace = (term: Term, name: string) => {
    if (!name.trim() || terms.some((x) => x.id !== term.id && normalize(x.name) === normalize(name))) {
      error(status.conflict);
      return false;
    }
    change(terms.map((x) => (x.id === term.id ? { ...term, name: name.trim() } : x)));
    return true;
  };
  return (
    <div className="stack">
      <p>
        {t(
          'Hinterlegen Sie Namen und Begriffe, die PseudoDoc erkennen soll. Legen Sie fest, was geschwärzt, pseudonymisiert oder unverändert übernommen wird.',
          'Inserire nomi e termini da riconoscere e scegliere se oscurarli, pseudonimizzarli o mantenerli.',
          'Add names and terms to recognise. Choose whether to redact, pseudonymise or leave them unchanged.',
        )}
      </p>
      <div className="mx-line wrap">
        <select
          aria-label={t('Bibliothek', 'Biblioteca', 'Library')}
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            select([]);
            query('');
          }}
        >
          <option value="">{t('Globale Bibliothek', 'Biblioteca globale', 'Global library')}</option>
          {projects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <button className="secondary push" onClick={() => setDialog('template')}>
          <Download />
          {t('Vorlage herunterladen', 'Scarica modello', 'Download template')}
        </button>
        <button className="secondary" onClick={load}>
          <Upload />
          {t('Importieren', 'Importa', 'Import')}
        </button>
        <button disabled={!terms.length} className="secondary" onClick={() => setDialog('export')}>
          <Download />
          {t('Exportieren', 'Esporta', 'Export')}
        </button>
      </div>
      <details>
        <summary>
          {t('So funktionieren Bibliotheken', 'Come funzionano le biblioteche', 'How libraries work')}
        </summary>
        <p>
          {t(
            'Projekt vor globaler Regel. Eine leere Behandlung übernimmt die nächste Regel. Änderungen gelten für neue Analysen.',
            'Il progetto ha la priorità. Lasciare vuoto per ereditare la regola successiva. Vale per le nuove analisi.',
            'Project rules take priority. A blank choice inherits the next rule. Applies to new analyses.',
          )}
        </p>
      </details>
      <div className="mx-card stack">
        <form
          className="mx-line wrap"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !draft.trim() ||
              terms.length >= 1000 ||
              terms.some((x) => normalize(x.name) === normalize(draft))
            )
              return error(status.conflict);
            change([
              ...terms,
              { id: uuid(), name: draft.trim(), category: normalize(draft) === 'alperia' ? 'org' : 'person' },
            ]);
            setDraft('');
            query('');
          }}
        >
          <input
            required
            maxLength={100}
            value={draft}
            aria-label={value}
            onFocus={(event) => event.target.select()}
            placeholder={value}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="primary">
            <Plus />
            {t('Hinzufügen', 'Aggiungi', 'Add')}
          </button>
          <input
            className="push"
            value={q}
            placeholder={t('Suchen', 'Cerca', 'Search')}
            onChange={(e) => query(e.target.value)}
          />
          <button
            className="secondary"
            type="button"
            disabled={!marks.length}
            title={t('Auswahl löschen', 'Elimina selezione', 'Delete selected')}
            onClick={() => {
              change(terms.filter((x) => !marks.includes(x.id)));
              select([]);
            }}
          >
            <Trash2 />
            {marks.length}
          </button>
        </form>
        {err && !dialog && <p role="alert">{err}</p>}
        <div>
          <div className="mx-terms">
            <span />
            <b>{value}</b>
            <b>{cat}</b>
            <b>{mode}</b>
          </div>
          {terms
            .filter((v) => normalize(v.name).includes(normalize(q)))
            .map((v) => (
              <div className="mx-terms" key={v.id}>
                <input
                  type="checkbox"
                  aria-label={v.name}
                  checked={marks.includes(v.id)}
                  onChange={(e) =>
                    select(e.target.checked ? [...marks, v.id] : marks.filter((k) => k !== v.id))
                  }
                />
                <input
                  maxLength={100}
                  aria-label={value}
                  defaultValue={v.name}
                  onBlur={(e) => {
                    if (e.target.value !== v.name && !replace(v, e.target.value)) e.target.value = v.name;
                  }}
                />
                <select
                  aria-label={cat}
                  value={v.category}
                  onChange={(e) => replace({ ...v, category: e.target.value as Term['category'] }, v.name)}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {categoryName(c, t)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={mode}
                  value={v.mode ?? ''}
                  onChange={(e) =>
                    replace({ ...v, mode: (e.target.value || undefined) as Term['mode'] }, v.name)
                  }
                >
                  <option value="">{t('Vorgabe', 'Predefinito', 'Default')}</option>
                  {modes.map((m) => (
                    <option key={m} value={m}>
                      {description(m, t)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
        </div>
      </div>
      {dialog && (
        <Popup t={t} close={close} title={title}>
          <b>{scope}</b>
          {dialog === 'preview' ? (
            <>
              <p>
                {Object.entries(status)
                  .map(([k, v]) => v + ' ' + rows.filter((r) => r.status === k).length)
                  .join(' · ')}
              </p>
              <div className="mx-scroll">
                {rows.map((r) => (
                  <label key={r.line} className="mx-line">
                    <input
                      type="checkbox"
                      disabled={r.status !== 'ok'}
                      checked={picked.includes(r.line)}
                      onChange={(e) =>
                        setPicked(e.target.checked ? [...picked, r.line] : picked.filter((l) => l !== r.line))
                      }
                    />
                    {r.line} · {r.name} · {r.value && categoryName(r.value.category, t)}{' '}
                    {r.value?.mode && description(r.value.mode, t)}
                    <b className="push">{status[r.status]}</b>
                  </label>
                ))}
              </div>
              <button
                className="primary"
                disabled={!picked.length || terms.length + picked.length > 1000}
                onClick={() => {
                  change([
                    ...terms,
                    ...rows.flatMap((r) => (r.value && picked.includes(r.line) ? [r.value] : [])),
                  ]);
                  close();
                }}
              >
                {t('Auswahl übernehmen', 'Importa selezione', 'Import selected')} ({picked.length})
              </button>
            </>
          ) : dialog === 'unlock' || dialog === 'protect' ? (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const password = String(new FormData(e.currentTarget).get('pass'));
                try {
                  if (file) {
                    const obj = (await unseal(file, password)) as { type: string; terms: Term[] };
                    if (obj.type !== 'library') throw Error();
                    review(
                      preview(
                        readTerms(obj.terms).map((x) => [x.name, x.category, x.mode ?? '']),
                        terms,
                      ),
                    );
                    return;
                  }
                  await download(
                    await seal({ type: 'library', schema: 1, terms }, password),
                    'PseudoDoc.pdlibrary',
                    'application/octet-stream',
                  );
                  close();
                } catch {
                  fail();
                }
              }}
            >
              <input
                name="pass"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={256}
                placeholder={t(
                  'Passwort · mindestens 10 Zeichen',
                  'Password · minimo 10 caratteri',
                  'Password · at least 10 characters',
                )}
              />
              <button className="primary">{t('Weiter', 'Avanti', 'Continue')}</button>
            </form>
          ) : (
            <>
              <p>
                {t(
                  'Excel und CSV sind unverschlüsselt.',
                  'Excel e CSV non sono cifrati.',
                  'Excel and CSV are unencrypted.',
                )}
              </p>
              <div className="mx-line">
                <button className="secondary" onClick={() => write('xlsx')}>
                  Excel (.xlsx)
                </button>
                <button className="secondary" onClick={() => write('csv')}>
                  CSV
                </button>
                {dialog === 'export' && (
                  <button className="secondary" onClick={() => setDialog('protect')}>
                    {t('Mit Passwort', 'Con password', 'Password protected')}
                  </button>
                )}
              </div>
            </>
          )}
          {err && <p role="alert">{err}</p>}
        </Popup>
      )}
    </div>
  );
}

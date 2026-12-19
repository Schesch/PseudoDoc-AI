import { useState } from 'react';
import { download } from '../../pro/src/files';
import { normalize, type Translate } from '../../pro/src/types';
import { archive, importArchive } from './exchange';
import { folder, reason, type Folder, type Data } from './core';
import { Popup, pick, problem, call } from './shared';
import type { Request } from './Workspace';
export function Confirm({
  t,
  request,
  close,
  data,
  replace,
  remove,
}: {
  t: Translate;
  request: Request;
  close: () => void;
  data: Data;
  replace: (p: Folder) => void;
  remove: () => void;
}) {
  const { kind, p, d, file } = request;
  const [name, set] = useState(kind === 'rename' ? p!.name : ''),
    [pass, password] = useState(''),
    [error, fail] = useState(''),
    [working, busy] = useState(false),
    [legacy, old] = useState(false);
  const [confirming, confirm] = useState(false);
  const deletion = kind === 'remove' || kind === 'clear',
    secret = kind === 'archive' || kind === 'import';
  const title = {
    new: t('Neues Projekt', 'Nuovo progetto', 'New project'),
    rename: t('Umbenennen', 'Rinomina', 'Rename'),
    remove: t('Aus PseudoDoc löschen', 'Elimina da PseudoDoc', 'Delete from PseudoDoc'),
    clear: t('Alle lokalen Daten löschen', 'Elimina tutti i dati locali', 'Delete all local data'),
    archive: t('Zur Weiterbearbeitung exportieren', 'Esporta per continuare', 'Export for further editing'),
    import: t('Projekt importieren', 'Importa progetto', 'Import project'),
  }[kind];
  const used = (value: string) =>
    data.projects.some((q) => !q.single && q.id !== p?.id && normalize(q.name) === normalize(value));
  async function submit() {
    if (deletion && !confirming) {
      confirm(true);
      return;
    }
    busy(true);
    fail('');
    try {
      if (deletion) remove();
      else if (kind === 'archive') {
        const bytes = await archive(p!, pass, d);
        await download(bytes, 'PseudoDoc.pdpro', 'application/octet-stream');
      } else if (kind === 'import') {
        const originals = legacy ? await pick('.pdf,.docx,.dotx,.xml', true) : undefined;
        if (legacy && !originals?.length) return;
        if (!(await call('busy', true))) throw Error('busy');
        let copy: Folder;
        try {
          copy = await importArchive(
            file!,
            pass,
            data.preferences.locale,
            data.preferences.main,
            data.office,
            originals,
          );
        } finally {
          await call('busy', false);
        }
        const base = copy.name.slice(0, 100);
        for (let n = 2; used(copy.name); n++) copy.name = base + ' (' + n + ')';
        replace(copy);
      } else
        replace(
          p ? { ...p, name: name.trim(), changed: Date.now() } : folder(name.trim(), data.preferences.locale),
        );
      close();
    } catch (e) {
      if (reason(e) === 'legacy') {
        if (legacy) fail(problem('source', t));
        old(true);
      } else if (reason(e) !== 'cancelled')
        fail(problem(['write', 'source', 'model', 'busy'].includes(reason(e)) ? reason(e) : 'archive', t));
    } finally {
      busy(false);
    }
  }
  return (
    <Popup
      t={t}
      close={() => {
        if (!working) close();
      }}
      title={confirming ? t('Endgültig löschen?', 'Eliminare definitivamente?', 'Delete permanently?') : title}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {deletion ? (
          <>
            {confirming && (
              <p className="mx-note">
                {t(
                  'Dieser Schritt kann nicht rückgängig gemacht werden.',
                  'Questa azione è irreversibile.',
                  'This cannot be undone.',
                )}
              </p>
            )}
            <strong>{d?.name ?? p?.name ?? 'PseudoDoc'}</strong>
            <p>
              {d
                ? t(
                    'Das Dokument und sein Bearbeitungsstand werden aus Verlauf und Projekt entfernt.',
                    'Il documento sarà rimosso dalla cronologia e dal progetto.',
                    'This removes the document and edits from history and its project.',
                  )
                : (p ? p.docs.length : data.projects.reduce((n, x) => n + x.docs.length, 0)) +
                  ' ' +
                  (p
                    ? t(
                        'Dokumente und die Projektbibliothek werden entfernt.',
                        'documenti e biblioteca del progetto saranno rimossi.',
                        'documents and the project library will be removed.',
                      )
                    : t(
                        'Dokumente, alle Projekte, Einstellungen und Bibliotheken werden entfernt.',
                        'documenti, tutti i progetti, le impostazioni e le biblioteche saranno rimossi.',
                        'documents, projects, settings and libraries will be removed.',
                      ))}
            </p>
            <small>
              {t(
                'Externe Originale und Ausgaben bleiben erhalten.',
                'Originali e risultati esterni restano intatti.',
                'External originals and results remain untouched.',
              )}
            </small>
          </>
        ) : secret ? (
          <>
            <p>
              {file
                ? file.name
                : t(
                    'Die verschlüsselte Kopie enthält Originaldaten und Zuordnungen. Bewahren Sie das Passwort getrennt auf.',
                    'La copia cifrata contiene dati originali e associazioni. Conserva la password separatamente.',
                    'The encrypted copy contains original data and mappings. Keep the password separately.',
                  )}
            </p>
            <label className="stack">
              {t(
                'Passwort · mindestens 10 Zeichen',
                'Password · almeno 10 caratteri',
                'Password · at least 10 characters',
              )}
              <input
                autoFocus
                type="password"
                autoComplete="new-password"
                value={pass}
                onChange={(e) => password(e.target.value)}
                maxLength={256}
              />
            </label>
            {legacy && (
              <p className="mx-note">
                {t(
                  'Ältere Kopie ohne Originale. Wählen Sie alle passenden Dateien zur erneuten Analyse.',
                  'Copia precedente senza originali. Seleziona i file per una nuova analisi.',
                  'Older copy without originals. Select matching originals for reanalysis.',
                )}
              </p>
            )}
          </>
        ) : (
          <>
            <label className="stack">
              {t('Projektname', 'Nome progetto', 'Project name')}
              <input autoFocus maxLength={110} value={name} onChange={(e) => set(e.target.value)} />
            </label>
            {used(name) && <small>{t('Name bereits vergeben', 'Nome già in uso', 'Name already in use')}</small>}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="mx-line">
          <button
            key={String(confirming)}
            type="button"
            className="secondary push"
            autoFocus={deletion}
            disabled={working}
            onClick={close}
          >
            {t('Abbrechen', 'Annulla', 'Cancel')}
          </button>
          <button
            type="submit"
            onClick={(e) => {
              if (confirming && e.detail > 1) e.preventDefault();
            }}
            className={confirming ? 'secondary danger' : 'primary'}
            disabled={working || (secret ? pass.length < 10 : !deletion && (!name.trim() || used(name)))}
          >
            {working
              ? '…'
              : legacy
                ? t('Originale auswählen', 'Seleziona originali', 'Choose originals')
                : deletion
                  ? confirming
                    ? t('Endgültig löschen', 'Elimina definitivamente', 'Delete permanently')
                    : t('Weiter', 'Continua', 'Continue')
                  : secret
                    ? title
                    : t('Speichern', 'Salva', 'Save')}
          </button>
        </div>
      </form>
    </Popup>
  );
}

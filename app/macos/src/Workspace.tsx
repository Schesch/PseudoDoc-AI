import { useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Download,
  FileUp,
  Folder,
  FolderPlus,
  PenLine,
  Upload,
  X,
} from 'lucide-react';
import { FileIcon } from '../../pro/src/ui';
import { normalize, type Translate } from '../../pro/src/types';
import { Processing } from './Preferences';
import type { Data, Entry, Folder as Project, Rules } from './core';
export type View = 'home' | 'projects' | 'library' | 'detection' | 'settings';
export type Request = {
  kind: 'new' | 'rename' | 'remove' | 'archive' | 'import' | 'clear';
  p?: Project;
  d?: Entry;
  file?: File;
};
type Props = {
  t: Translate;
  data: Data;
  view: View;
  query: string;
  project?: Project;
  rules: (r: Rules) => void;
  select: (p?: Project) => void;
  all: () => void;
  read: (files?: File[]) => void;
  open: (d: Entry) => void;
  save: (d: Entry) => void;
  batch: (p: Project) => void;
  ask: (r: Request) => void;
  locked: boolean;
};
const state = (d: Entry) =>
  d.failure ? 4 : d.exported !== undefined ? (d.revision === d.exported ? 2 : 3) : d.revision ? 1 : 0;
export function Workspace({
  t,
  data,
  view,
  query,
  project,
  rules,
  select,
  all,
  read,
  open,
  save,
  batch,
  ask,
  locked,
}: Props) {
  const [filter, set] = useState(-1),
    [drag, over] = useState(false);
  const start = view === 'home' && !project;
  const labels = [
    t('Analysiert', 'Analizzato', 'Analysed'),
    t('Bearbeitet', 'Modificato', 'Edited'),
    t('Exportiert', 'Esportato', 'Exported'),
    t('Seit Export geändert', 'Modificato dopo l’esportazione', 'Edited after export'),
    t('Fehler', 'Errore', 'Error'),
  ];
  const needle = normalize(query);
  const match = (s: string) => normalize(s).includes(needle);
  const projects = data.projects.filter((p) => !p.single && match(p.name)).sort((a, b) => b.changed - a.changed);
  const entries = (project ? [project] : data.projects)
    .flatMap((p) => p.docs.map((d) => ({ d, p })))
    .filter(({ p, d }) => (filter === -1 || filter === state(d)) && match(d.name + ' ' + p.name))
    .sort((a, b) => b.d.changed - a.d.changed);
  const when = (n: number) =>
    new Date(n).toLocaleString(data.preferences.locale, { dateStyle: 'short', timeStyle: 'short' });
  const create = t('Neues Projekt', 'Nuovo progetto', 'New project'),
    upload = t('Projekt importieren', 'Importa progetto', 'Import project');
  const add = t('Dokumente hinzufügen', 'Aggiungi documenti', 'Add documents'),
    saveLabel = t('Ergebnisse speichern', 'Salva risultati', 'Save results'),
    copy = t('Zur Weiterbearbeitung exportieren', 'Esporta per continuare', 'Export for further editing');
  const remove = t('Aus PseudoDoc löschen', 'Elimina da PseudoDoc', 'Delete from PseudoDoc'),
    rename = t('Umbenennen', 'Rinomina', 'Rename');
  const plus = (
    <button className="secondary" onClick={() => ask({ kind: 'new' })}>
      <FolderPlus />
      {create}
    </button>
  );
  return (
    <div
      className="mx-desk"
      onDragOver={(e) => {
        e.preventDefault();
        over(true);
      }}
      onDragLeave={() => over(false)}
      onDrop={(e) => {
        e.preventDefault();
        over(false);
        if (!locked) read(Array.from(e.dataTransfer.files));
      }}
    >
      {start && (
        <>
          <h1>{t('Arbeitsbereich', 'Area di lavoro', 'Workspace')}</h1>
          <div className="mx-start">
            <button
              disabled={locked}
              className={'mx-card mx-drop start-main' + (drag ? ' hover' : '')}
              onClick={() => read()}
            >
              <FileUp />
              <strong>{t('Dokument öffnen', 'Apri documento', 'Open document')}</strong>
              <small>
                {t(
                  'PDF, DOCX, DOTX oder Word-XML auswählen oder hierher ziehen',
                  'Seleziona o trascina qui PDF, DOCX, DOTX o XML Word',
                  'Select or drop PDF, DOCX, DOTX or Word XML files here',
                )}
              </small>
            </button>
            <Processing t={t} r={data.preferences.main} set={rules} />
          </div>
        </>
      )}
      {!project && (
        <>
          <div className="mx-line wrap">
            {start ? (
              <h2>{t('Projekte', 'Progetti', 'Projects')}</h2>
            ) : (
              <h1>{t('Projekte', 'Progetti', 'Projects')}</h1>
            )}
            <span className="count">{projects.length}</span>
            <div className="push" />
            {start && (
              <button className="subtle" onClick={all}>
                {t('Alle Projekte', 'Tutti i progetti', 'All projects')} <ArrowRight />
              </button>
            )}
            <button disabled={locked} className="secondary" onClick={() => ask({ kind: 'import' })}>
              <Upload />
              {upload}
            </button>
            {plus}
          </div>
          {projects.length ? (
            <div className={'mx-folders' + (start ? ' strip' : '')}>
              {projects.map((p) => (
                <article key={p.id} className="mx-card">
                  <button className="mx-folder" onClick={() => select(p)}>
                    <Folder />
                    <strong>{p.name}</strong>
                    <small>
                      {p.docs.length} {t('Dok.', 'doc.', 'docs')} · {when(p.changed)}
                    </small>
                  </button>
                  {!start && (
                    <div className="mx-line">
                      <button className="subtle" onClick={() => ask({ kind: 'rename', p })}>
                        <PenLine />
                        {rename}
                      </button>
                      <button className="icon-btn push" title={remove} onClick={() => ask({ kind: 'remove', p })}>
                        <X />
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="mx-empty">
              {query
                ? t('Keine passenden Projekte', 'Nessun progetto trovato', 'No matching projects')
                : t(
                    'Bündeln Sie zusammengehörige Dateien in einem Projekt für gemeinsame Platzhalter.',
                    'Raggruppa i documenti per condividere i segnaposto.',
                    'Group related files in a project to share placeholders.',
                  )}
            </div>
          )}
        </>
      )}
      {project && (
        <>
          <button className="subtle" onClick={() => select()}>
            <ArrowLeft />
            {t('Zurück', 'Indietro', 'Back')}
          </button>
          <div className="mx-line wrap">
            <h1>{project.name}</h1>
            <button className="icon-btn" title={rename} onClick={() => ask({ kind: 'rename', p: project })}>
              <PenLine />
            </button>
            <button className="icon-btn" title={remove} onClick={() => ask({ kind: 'remove', p: project })}>
              <X />
            </button>
          </div>
          <div className="mx-line wrap">
            <button disabled={locked} className="primary" onClick={() => read()}>
              <FileUp />
              {add}
            </button>
            <button className="secondary" disabled={!project.docs.length || locked} onClick={() => batch(project)}>
              <Download />
              {saveLabel}
            </button>
            <button className="secondary" disabled={locked} onClick={() => ask({ kind: 'archive', p: project })}>
              <Archive />
              {copy}
            </button>
          </div>
        </>
      )}
      {(start || project) && (
        <>
          <div className="mx-line">
            <h2>{project ? t('Dokumente', 'Documenti', 'Documents') : t('Verlauf', 'Cronologia', 'History')}</h2>
            <span className="count">{entries.length}</span>
            <select
              aria-label={t('Status', 'Stato', 'Status')}
              className="push"
              value={filter}
              onChange={(e) => set(+e.target.value)}
            >
              <option value="-1">{t('Alle Status', 'Tutti gli stati', 'All statuses')}</option>
              {labels.map((v, i) => (
                <option key={i} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {entries.length ? (
            <div className="mx-card mx-history">
              {entries.map(({ p, d }) => (
                <div key={d.id} className="mx-line mx-row">
                  <button className="mx-file" onClick={() => open(d)}>
                    <FileIcon format={d.format} />
                    <span>
                      <b>{d.name}</b>
                      <small>
                        {p.single ? t('Einzeldokument', 'Documento singolo', 'Single document') : p.name}
                      </small>
                    </span>
                  </button>
                  <span className={'mx-tag s' + state(d)}>{labels[state(d)]}</span>
                  <small>{when(d.changed)}</small>
                  <button
                    className="icon-btn"
                    title={t('Exportieren', 'Esporta', 'Export')}
                    onClick={() => save(d)}
                  >
                    <Download />
                  </button>
                  <button
                    className="icon-btn"
                    title={copy}
                    disabled={locked}
                    onClick={() => ask({ kind: 'archive', p, d })}
                  >
                    <Archive />
                  </button>
                  <button className="icon-btn" title={remove} onClick={() => ask({ kind: 'remove', p, d })}>
                    <X />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="mx-empty">
              {filter !== -1 || query
                ? t('Keine passenden Dokumente', 'Nessun documento trovato', 'No matching documents')
                : t(
                    'Hier erscheinen Ihre lokal gespeicherten Dokumente.',
                    'Qui troverai i documenti salvati localmente.',
                    'Your locally saved documents will appear here.',
                  )}{' '}
              <button className="subtle" disabled={locked} onClick={() => read()}>
                {add} →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

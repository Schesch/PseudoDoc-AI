import { useEffect, useRef, type ReactNode } from 'react';
import { FileText, Folder, Star, X, ChevronRight, FileCheck2, ScanLine } from 'lucide-react';
import { SEP, documentCount, plural, type Doc, type Project, type Term, type Translate } from './types';
import { hitsFor } from './recognition';
export function Dialog({
  title,
  children,
  close,
  closeLabel,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close?: () => void;
  closeLabel: string;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : undefined}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close?.();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-heading">
          <h2>{title}</h2>
          {close && (
            <button className="icon-btn" aria-label={closeLabel} onClick={close}>
              <X />
            </button>
          )}
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function FileIcon({ format, scan = false }: { format: Doc['format']; scan?: boolean }) {
  return (
    <span className={'file-icon ' + (format === 'PDF' ? 'pdf' : 'word')}>
      {scan ? <ScanLine /> : <FileText />}
      <small>{format}</small>
    </span>
  );
}
export function FolderArt({ color = 'lime', large = false }: { color?: Project['color']; large?: boolean }) {
  return (
    <span aria-hidden="true" className={'folder-art ' + color + (large ? ' large' : '')}>
      <i className="folder-back" />
      <i className="folder-paper paper-a" />
      <i className="folder-paper paper-b" />
      <i className="folder-front">
        <b />
        <b />
      </i>
    </span>
  );
}
export function ProjectCard({
  p,
  t,
  open,
  pin,
}: {
  p: Project;
  t: Translate;
  open: () => void;
  pin: () => void;
}) {
  return (
    <article className={'project-card ' + p.color}>
      <button className="card-open" onClick={open}>
        <FolderArt color={p.color} />
        <span className="card-ref">{p.ref || '—'}</span>
        <strong>{p.name}</strong>
        <span className="card-count">
          <FileText size={14} />
          {documentCount(p.docs.length, t)}
        </span>
      </button>
      <button
        className={'card-pin icon-btn ' + (p.pinned ? 'is-pinned' : '')}
        aria-label={
          p.pinned
            ? t('Mappe lösen', 'Rimuovi dai preferiti', 'Unpin folder')
            : t('Mappe anheften', 'Aggiungi ai preferiti', 'Pin folder')
        }
        onClick={pin}
      >
        <Star size={16} />
      </button>
    </article>
  );
}
/** Paket 8: Tastenkürzel je Betriebssystem („⌘Z“ unter macOS, „Strg+Z“ unter Windows). */
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const keyLabel = (key: string, t: Translate, shift = false) =>
  process.env.PSEUDODOC_PLATFORM === 'macos' || (isMac && process.env.PSEUDODOC_PLATFORM !== 'windows')
    ? (shift ? '⇧' : '') + '⌘' + key
    : t('Strg', 'Ctrl', 'Ctrl') + '+' + (shift ? t('Umschalt', 'Maiusc', 'Shift') + '+' : '') + key;
/** Exportzeit; liegt der Export nicht am selben Tag, mit Datum (Paket 7). */
export const exportedAt = (iso: string) => {
  const d = new Date(iso),
    time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : d.toLocaleDateString([], { day: '2-digit', month: '2-digit' }) + ' ' + time;
};
export type DocState = 'relink' | 'exported' | 'blocked' | 'ready';
export function docState(d: Doc, p: Project): DocState {
  if (!d.attached) return 'relink';
  if (!d.protectedExport || (d.imported && !p.models.every((m) => d.modelResults?.[m]))) return 'blocked';
  return d.lastExport ? 'exported' : 'ready';
}
export function DocumentTable({
  items,
  t,
  open,
  office,
  folder = false,
  notes = {},
  remove,
}: {
  items: { doc: Doc; project: Project }[];
  t: Translate;
  open: (p: Project, d: Doc) => void;
  office: Term[];
  folder?: boolean;
  notes?: Record<string, string>;
  remove?: (d: Doc) => void;
}) {
  return (
    <div className={'doc-table ' + (folder ? 'in-folder' : '')} role="list" aria-label={t('Dokumente', 'Documenti', 'Documents')}>
      <div className="doc-row table-head" aria-hidden="true">
        <span>{t('Dokument', 'Documento', 'Document')}</span>
        <span>{folder ? t('Fundstellen', 'Occorrenze', 'Findings') : t('Ablage', 'Posizione', 'Location')}</span>
        <span>{t('Status', 'Stato', 'Status')}</span>
        <span />
      </div>
      {items.map(({ doc: d, project: p }) => {
        const state = docState(d, p);
        let found = 0;
        if (folder)
          try {
            found = hitsFor(d, p, office).length;
          } catch {
            found = 0;
          }
        return (
          <div className="doc-line" role="listitem" key={p.id + '/' + d.id}>
          <button className="doc-row" onClick={() => open(p, d)}>
            <span className="file-name">
              <FileIcon format={d.format} scan={d.pages.some((pg) => pg.scan)} />
              <span>
                <b>{d.name}</b>
                <small>
                  {d.format === 'DOCX' ? 'Word' : 'PDF'}
                  {SEP}
                  {d.language}
                </small>
              </span>
            </span>
            <span className="table-project">
              {folder ? (
                <>
                  {plural(found, t, ['Stelle', 'Stellen'], ['occorrenza', 'occorrenze'], ['finding', 'findings'])}
                  {(d.areas ?? []).length
                    ? SEP +
                      (d.areas ?? []).length +
                      ' ' +
                      ((d.areas ?? []).length === 1 ? t('Bereich', 'area', 'area') : t('Bereiche', 'aree', 'areas'))
                    : ''}
                </>
              ) : p.single ? (
                <>
                  <FileText size={14} />
                  {t('Einzeldokument', 'Documento singolo', 'Single document')}
                </>
              ) : (
                <>
                  <Folder size={14} />
                  {p.name}
                </>
              )}
            </span>
            <span className={'status ' + state}>
              <i />
              {state === 'relink'
                ? t('Datei zuordnen', 'Ricollega file', 'Relink file')
                : state === 'exported'
                  ? t('Exportiert', 'Esportato', 'Exported') + ' ' + exportedAt(d.lastExport!)
                  : state === 'blocked'
                    ? t('Nur KI-Text', 'Solo testo IA', 'AI text only')
                    : t('Exportbereit', 'Pronto', 'Ready')}
              {notes[d.id] ? SEP + notes[d.id] : ''}
            </span>
            <ChevronRight className="row-arrow" size={15} />
          </button>
          {remove && (
            <button
              className="icon-btn row-remove"
              aria-label={t('Aus Mappe entfernen', 'Rimuovi dal fascicolo', 'Remove from folder') + ': ' + d.name}
              title={t('Aus Mappe entfernen', 'Rimuovi dal fascicolo', 'Remove from folder')}
              onClick={() => remove(d)}
            >
              <X size={14} />
            </button>
          )}
          </div>
        );
      })}
      {!items.length && (
        <div className="empty">
          <FileCheck2 />
          {t('Noch keine Dokumente.', 'Nessun documento.', 'No documents yet.')}
        </div>
      )}
    </div>
  );
}

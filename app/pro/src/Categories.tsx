import { useMemo, useState } from 'react';
import { Highlighter, Lock } from 'lucide-react';
import { Dialog } from './ui';
import { hitsFor } from './recognition';
import { redactCategories } from './output';
import { categories, categoryShort, plural, type Category, type Doc, type Project, type Term, type Translate } from './types';

/** Mehrere Kategorien auf einmal schwärzen: Auswahl der Arten von Angaben, im Dokument oder in der ganzen Mappe. */
export function CategoryRedact({
  p,
  doc,
  office,
  t,
  apply,
  close,
}: {
  p: Project;
  doc: Doc;
  office: Term[];
  t: Translate;
  apply: (cats: Category[], docId?: string) => void;
  close: () => void;
}) {
  const folder = !p.single && p.docs.length > 1;
  const [scope, setScope] = useState<'doc' | 'folder'>('doc'),
    [picked, setPicked] = useState<Category[]>([]);
  const docId = scope === 'doc' ? doc.id : undefined;
  // Vorhandene Kategorien mit Anzahl der Stellen im gewählten Umfang.
  const counts = useMemo(() => {
    const out = new Map<Category, number>();
    for (const d of p.docs.filter((x) => !docId || x.id === docId))
      try {
        for (const h of hitsFor(d, p, office)) out.set(h.category, (out.get(h.category) ?? 0) + 1);
      } catch {
        // Dokument ohne auswertbare Erkennung.
      }
    return out;
  }, [p, office, docId]);
  const present = categories.filter((c) => counts.has(c));
  const preview = useMemo(() => redactCategories(p, picked, office, docId), [p, picked, office, docId]);
  const toggle = (c: Category) => setPicked((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  return (
    <Dialog title={t('Nach Kategorie schwärzen', 'Oscura per categoria', 'Redact by category')} close={close} closeLabel={t('Schließen', 'Chiudi', 'Close')}>
      <p className="muted">
        {t(
          'Wählen Sie, welche Arten von Angaben geschwärzt werden. Alle Stellen dieser Kategorien werden auf einmal umgestellt.',
          'Scegli quali tipi di dati oscurare. Tutte le occorrenze di queste categorie vengono impostate in una volta.',
          'Choose which kinds of data to redact. All occurrences in these categories are set at once.',
        )}
      </p>
      {folder && (
        <div className="seg scope-seg" role="radiogroup" aria-label={t('Umfang', 'Ambito', 'Scope')}>
          {(
            [
              ['doc', t('Dieses Dokument', 'Questo documento', 'This document')],
              ['folder', t('Alle Dokumente der Mappe', 'Tutti i documenti del fascicolo', 'All documents in the folder')],
            ] as const
          ).map(([v, label]) => (
            <button key={v} role="radio" aria-checked={scope === v} className={scope === v ? 'active' : ''} onClick={() => setScope(v)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <fieldset className="cat-pick">
        <legend>{t('Kategorien', 'Categorie', 'Categories')}</legend>
        {present.map((c) => (
          <label key={c}>
            <input type="checkbox" checked={picked.includes(c)} onChange={() => toggle(c)} />
            <i className={'entity-dot ' + c} />
            <span>{categoryShort(c, t)}</span>
            <small>{counts.get(c)}</small>
          </label>
        ))}
        {!present.length && <p className="muted">{t('Keine Fundstellen.', 'Nessuna occorrenza.', 'No findings.')}</p>}
      </fieldset>
      {present.length > 1 && (
        <button
          className="link-button"
          onClick={() => setPicked(picked.length === present.length ? [] : present)}
        >
          {picked.length === present.length
            ? t('Auswahl aufheben', 'Deseleziona tutto', 'Clear selection')
            : t('Alle auswählen', 'Seleziona tutto', 'Select all')}
        </button>
      )}
      <p className="small cat-result" aria-live="polite">
        {picked.length && !preview.changed && !preview.locked
          ? t(
              'Alle Stellen dieser Kategorien sind bereits geschwärzt.',
              'Tutte le occorrenze di queste categorie sono già oscurate.',
              'All occurrences in these categories are already redacted.',
            )
          : picked.length
          ? plural(
              preview.changed,
              t,
              ['Stelle wird geschwärzt', 'Stellen werden geschwärzt'],
              ['occorrenza verrà oscurata', 'occorrenze verranno oscurate'],
              ['occurrence will be redacted', 'occurrences will be redacted'],
            )
          : t('Noch keine Kategorie gewählt.', 'Nessuna categoria scelta.', 'No category selected yet.')}
      </p>
      {!!(preview.locked || preview.never) && (
        <p className="small lock-line">
          <Lock />
          {[
            preview.locked
              ? plural(
                  preview.locked,
                  t,
                  ['einzeln entschiedene Stelle bleibt', 'einzeln entschiedene Stellen bleiben'],
                  ['scelta individuale resta', 'scelte individuali restano'],
                  ['individually decided occurrence stays', 'individually decided occurrences stay'],
                )
              : '',
            preview.never
              ? plural(
                  preview.never,
                  t,
                  ['Stelle mit „Nie verändern“ bleibt sichtbar', 'Stellen mit „Nie verändern“ bleiben sichtbar'],
                  ['occorrenza con «Mai modificare» resta visibile', 'occorrenze con «Mai modificare» restano visibili'],
                  ['occurrence marked “Never change” stays visible', 'occurrences marked “Never change” stay visible'],
                )
              : '',
          ]
            .filter(Boolean)
            .join(' | ')}
        </p>
      )}
      <div className="dialog-actions">
        <button className="secondary" onClick={close}>
          {t('Abbrechen', 'Annulla', 'Cancel')}
        </button>
        <button
          className="primary"
          disabled={!picked.length || !preview.changed}
          onClick={() => {
            apply(picked, docId);
            close();
          }}
        >
          <Highlighter />
          {t('Schwärzen', 'Oscura', 'Redact')}
        </button>
      </div>
    </Dialog>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, FileText, Folder, Highlighter, Lock, Search, Tag, X } from 'lucide-react';
import { searchable, searchText, type Match } from './text-search';
import { documentCount, plural, type Doc, type Hit, type Project, type Term, type Translate } from './types';

const idOf = (m: Match) => m.docId + '#' + m.key;
export function useTextSearch(p: Project, doc: Doc, hits: Hit[], office: Term[], goTo: (page: number) => void) {
  const [active, setActive] = useState(false), [query, setQuery] = useState(''),
    [folder, setFolder] = useState(false), [matchCase, setMatchCase] = useState(false),
    [index, setIndex] = useState(0), [excluded, exclude] = useState(new Set<string>()),
    [limit, setLimit] = useState(40), [showMasked, toggleMasked] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const source = useMemo(() => active ? searchable(p, office, doc, hits, folder) : { pages: [], skipped: [] },
    [active, p, office, doc, hits, folder]);
  const results = useMemo(() => query.trim() ? searchText(source.pages, query, matchCase) : [], [source, query, matchCase]);
  const open = results.filter((m) => m.status === 'open');
  const chosen = open.filter((m) => !excluded.has(idOf(m)));
  const listed = results.filter((m) => showMasked || m.status !== 'masked');
  const local = listed.filter((m) => m.docId === doc.id);
  const current = local[index] ?? local[0];
  const firstPage = local[0]?.page;
  useEffect(() => {
    if (firstPage !== undefined) goTo(firstPage);
  }, [firstPage, query, folder, matchCase, showMasked]);
  const jump = (m: Match) => {
    setIndex(local.indexOf(m));
    goTo(m.page);
  };
  const step = (direction: number) => {
    if (local.length) jump(local[(local.indexOf(current!) + local.length + direction) % local.length]!);
  };
  function update(term: string, all: boolean, exact: boolean) {
    setQuery(term);
    setFolder(all);
    setMatchCase(exact);
    exclude(new Set());
    setLimit(40);
    setIndex(0);
    toggleMasked(false);
  }
  function show(term: string) {
    setActive(true);
    update(term, false, false);
    requestAnimationFrame(() => input.current?.select());
  }
  function close() {
    setActive(false);
    setQuery('');
    exclude(new Set());
  }
  return { active, query, folder, matchCase, input, results, open, current, local, chosen, skipped: source.skipped,
    show, update, close, step, jump, limit, setLimit, excluded, exclude, listed, showMasked,
    toggleMasked() { setIndex(0); toggleMasked(!showMasked); } };
}

export function TextSearch({ search: s, p, doc, t, apply }: {
  search: ReturnType<typeof useTextSearch>; p: Project; doc: Doc; t: Translate;
  apply: (items: Match[], mode: 'alias' | 'redact') => void;
}) {
  const { open, chosen, results, excluded, query, matchCase, folder, current } = s;
  const docs = p.docs.filter((d) => results.some((x) => x.docId === d.id));
  const masked = results.filter((x) => x.status === 'masked').length;
  const tooMany = docs.some((d) => {
    const items = chosen.filter((m) => m.docId === d.id);
    return Object.keys(d.manual).length + items.filter((m) => m.key.endsWith('/other') && !d.manual[m.key]).length > 2000 ||
      Object.keys(d.choices).length + items.length > 10000;
  });
  const labels = {
    locked: t('Einzelentscheidung oder Ausnahme', 'Scelta individuale o eccezione', 'Individual choice or exception'),
    masked: t('Schon markiert', 'Già segnato', 'Already marked'),
    overlap: t('Bitte einzeln markieren', 'Seleziona singolarmente', 'Select individually'),
  };
  return (
    <div className="text-search">
      <div className="section-title">
        <h2>{t('Text suchen', 'Cerca testo', 'Find text')}</h2>
        <button className="icon-btn" onClick={s.close} aria-label={t('Suche schließen', 'Chiudi ricerca', 'Close search')}><X /></button>
      </div>
      <div className="search-box">
        <Search />
        <input ref={s.input} value={query} maxLength={600} spellCheck={false} autoComplete="off"
          placeholder={t('Wort oder Wortgruppe', 'Parola o frase', 'Word or phrase')}
          aria-label={t('Begriff im Dokument suchen', 'Cerca nel documento', 'Search the document')}
          onChange={(e) => s.update(e.target.value, folder, matchCase)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); s.step(e.shiftKey ? -1 : 1); }
          }} />
        <button className="icon-btn case" aria-pressed={matchCase}
          title={t('Groß- und Kleinschreibung beachten', 'Distingui maiuscole e minuscole', 'Match case')}
          aria-label={t('Groß- und Kleinschreibung beachten', 'Distingui maiuscole e minuscole', 'Match case')}
          onClick={() => s.update(query, folder, !matchCase)}><span aria-hidden="true">Aa</span></button>
      </div>
      {!p.single && p.docs.length > 1 && <div className="seg find-scope">
        <button className={!folder ? 'active' : ''} aria-pressed={!folder} onClick={() => s.update(query, false, matchCase)}>
          <FileText />{t('Dokument', 'Documento', 'Document')}
        </button>
        <button className={folder ? 'active' : ''} aria-pressed={folder} onClick={() => s.update(query, true, matchCase)}>
          <Folder />{t('Ganze Mappe', 'Intero fascicolo', 'Entire folder')}
        </button>
      </div>}
      <p className="muted small">{t('Ganze Wörter im lesbaren Text. Markierte Stellen und Ausnahmen bleiben erhalten.',
        'Parole intere nel testo leggibile. Selezioni ed eccezioni restano invariate.',
        'Whole words in readable text. Existing marks and exceptions stay unchanged.')}</p>
      {!!s.skipped.length && <p className="notice">{t('Nicht vollständig durchsuchbar', 'Ricerca parziale', 'Not fully searchable')} — {s.skipped.join(', ')}</p>}
      <div className="find-info" role="status">
        {!query.trim() ? t('Text eingeben oder im Dokument auswählen.', 'Digita o seleziona il testo nel documento.', 'Type or select text in the document.')
          : plural(results.length, t, ['Treffer', 'Treffer'], ['risultato', 'risultati'], ['match', 'matches']) +
            (folder && docs.length ? ' / ' + documentCount(docs.length, t) : '')}
        {s.local.length > 1 && <span>
          <button className="icon-btn" aria-label={t('Vorheriger Treffer im Dokument', 'Precedente nel documento', 'Previous match in document')} onClick={() => s.step(-1)}><ChevronUp /></button>
          <button className="icon-btn" aria-label={t('Nächster Treffer im Dokument', 'Successivo nel documento', 'Next match in document')} onClick={() => s.step(1)}><ChevronDown /></button>
        </span>}
      </div>
      <div className="find-toggles">
      {!!open.length && <button className="link-button find-all"
        onClick={() => s.exclude(chosen.length === open.length ? new Set(open.map(idOf)) : new Set())}>
        <Check />{chosen.length === open.length ? t('Auswahl aufheben', 'Deseleziona tutto', 'Clear selection') : t('Alle auswählen', 'Seleziona tutto', 'Select all')}
      </button>}
      {!!masked && <button className="link-button" aria-pressed={s.showMasked} onClick={s.toggleMasked}>
        {s.showMasked ? t('Markierte ausblenden', 'Nascondi segnati', 'Hide marked') :
          t('Markierte zeigen', 'Mostra segnati', 'Show marked')} ({masked})
      </button>}
      </div>
      <div className="find-list">
        {!!results.length && !s.listed.length && <p className="muted small">
          {t('Alle Treffer sind schon markiert.', 'Tutte le occorrenze sono già segnate.', 'All matches are already marked.')}
        </p>}
        {s.listed.slice(0, s.limit).map((m, i) => {
          const d = docs.find((d) => d.id === m.docId)!;
          const line = d.pages[m.page]!.lines.join('\n'), id = idOf(m);
          const start = Math.max(line.lastIndexOf('\n', m.start - 1) + 1, m.start - 32);
          const nextLine = line.indexOf('\n', m.end);
          const end = Math.min(nextLine < 0 ? line.length : nextLine, m.end + 34);
          const context = <>
            {start > 0 && line[start - 1] !== '\n' && '…'}{line.slice(start, m.start)}<mark>{m.text}</mark>{line.slice(m.end, end)}
            {end < line.length && line[end] !== '\n' && '…'}
          </>;
          return <div key={id} className={'find-row' + (current === m ? ' current' : '')}>
            {folder && s.listed[i - 1]?.docId !== m.docId && <strong>{d.name}</strong>}
            {m.status !== 'open' ? <Lock /> :
              <input type="checkbox" checked={!excluded.has(id)}
                aria-label={d.name + ' / ' + (m.page + 1) + ' / ' + m.text + ' (' + (i + 1) + ')'}
                onChange={() => { const next = new Set(excluded); if (!next.delete(id)) next.add(id); s.exclude(next); }} />}
            <div>
              {d === doc ? <button className="find-jump" onClick={() => s.jump(m)}>{context}</button> : <span>{context}</span>}
              <small>{d.format === 'DOCX' ? 'Word' : t('Seite ', 'Pagina ', 'Page ') + (m.page + 1)}
                {m.status !== 'open' && ' / ' + labels[m.status]}</small>
            </div>
          </div>;
        })}
        {s.listed.length > s.limit && <button className="link-button" onClick={() => s.setLimit(s.limit + 40)}>
          {t('Weitere anzeigen', 'Mostra altri', 'Show more')}</button>}
      </div>
      {!!results.length && <div className="find-actions">
        <b>{chosen.length} {t('ausgewählt', 'selezionati', 'selected')} / {documentCount(new Set(chosen.map((m) => m.docId)).size, t)}</b>
        {tooMany && <p className="error">{t('Bitte weniger Stellen wählen.', 'Seleziona meno occorrenze.', 'Select fewer matches.')}</p>}
        <button className="primary" disabled={!chosen.length || tooMany} onClick={() => apply(chosen, 'redact')}>
          <Highlighter />{chosen.length > 1 && chosen.length === open.length
            ? t('Alle ' + chosen.length + ' schwärzen', 'Oscura tutte (' + chosen.length + ')', 'Redact all ' + chosen.length)
            : t('Auswahl schwärzen', 'Oscura selezione', 'Redact selection')}
        </button>
        <button className="secondary" disabled={!chosen.length || tooMany} onClick={() => apply(chosen, 'alias')}>
          <Tag />{t('Pseudonymisieren', 'Pseudonimizza', 'Pseudonymise')}
        </button>
      </div>}
    </div>
  );
}

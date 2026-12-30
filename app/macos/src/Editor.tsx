import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Highlighter,
  MousePointer2,
  PanelRight,
  Redo2,
  Search,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import {
  categories,
  categoryName,
  normalize,
  uuid,
  type Category,
  type Mode,
  type Term,
  type Translate,
} from '../../pro/src/types';
import { FileIcon } from '../../pro/src/ui';
import { findTerm } from '../../pro/src/recognition';
import {
  assign,
  countBy,
  description,
  effective,
  key,
  manual,
  modes,
  pageText,
  reason,
  source,
  spanText,
  type Entry,
  type Folder,
  type Mark,
  type Mask,
  type Rules,
  type Span,
} from './core';
import { Pages, type Context } from './Paper';
import { Popup, problem } from './shared';
import { produce } from './output';
import { AI, Export, Zoom, width } from './Preview';

function search(d: Entry, query: string, whole = false, exact = false) {
  const value = query.trim();
  if (!value) return [];
  return d.pages.flatMap((_, page) => {
    const text = pageText(d, page);
    const hits = whole
      ? findTerm(text, value)
      : Array.from(
          text.matchAll(
            new RegExp(value.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), exact ? 'gu' : 'giu'),
          ),
          (m) => ({ start: m.index!, end: m.index! + m[0].length, text: m[0] }),
        );
    return hits
      .filter((x) => !exact || x.text.replace(/\s+/g, ' ') === value.replace(/\s+/g, ' '))
      .map((x) => ({ ...x, page }));
  });
}
type Props = {
  d: Entry;
  p: Folder;
  t: Translate;
  status: string;
  office: Term[];
  rules: Rules;
  raster: boolean;
  back: () => void;
  update: (d: Entry, serial: Folder['serial']) => void;
  library: (term: Term, global: boolean) => boolean;
  saved: () => void;
};
export function Editor({ d, p, t, status, office, rules, raster, back, update, library, saved }: Props) {
  const [view, setView] = useState<'original' | 'edit' | 'result'>('edit'),
    [area, draw] = useState(false),
    [selected, select] = useState(''),
    [panel, toggle] = useState(true),
    [zoom, scale] = useState(1);
  const [page, setPage] = useState(0),
    [query, change] = useState(''),
    [whole, words] = useState(false),
    [exact, match] = useState(false),
    [searching, showSearch] = useState(false),
    [pos, move] = useState(0);
  const [popup, open] = useState<Context>(),
    [all, applyAll] = useState(false),
    [category, choose] = useState<Category>('person'),
    [dest, target] = useState(false);
  const [release, setRelease] = useState(''),
    [filter, filterBy] = useState<Mode>(),
    [cat, byCategory] = useState(''),
    [q, find] = useState(''),
    [focus, focusOn] = useState<Span>();
  const [preview, result] = useState<{ entry: Entry; bytes: Uint8Array }>(),
    [error, fail] = useState(''),
    [proposal, propose] = useState<{ d: Entry; p: Folder }>();
  const box = useRef<HTMLDivElement>(null),
    pop = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  const history = useRef<{ past: Entry[]; future: Entry[] }>({ past: [], future: [] }).current;
  const hits = useMemo(() => effective(d), [d]),
    matches = useMemo(() => search(d, query, whole, exact), [d, query, whole, exact]);
  const shown = hits.filter(
    (m) =>
      (!filter || filter === m.mode) && (!cat || cat === m.category) && normalize(m.text).includes(normalize(q)),
  );
  const groups = new Map<string, Mark[]>();
  for (const h of shown) {
    const id = h.category + '-' + h.mode + '-' + normalize(h.text);
    groups.set(id, [...(groups.get(id) ?? []), h]);
  }
  const first = popup?.spans[0],
    value = first ? spanText(d, first) : '',
    occurrences = useMemo(() => search(d, value, true), [d, value]);
  const original = t('Original', 'Originale', 'Original'),
    edit = t('Bearbeiten', 'Modifica', 'Edit'),
    out = t('Ergebnis', 'Risultato', 'Result');
  const searchLabel = t('Text suchen', 'Cerca testo', 'Find text'),
    exportLabel = t('Exportieren', 'Esporta', 'Export'),
    ai = t('Für KI vorbereiten', 'Prepara per IA', 'Prepare for AI');
  function reset() {
    open(undefined);
    select('');
    fail('');
    window.getSelection()?.removeAllRanges();
  }
  function commit(next: Entry, tree = p, track = true) {
    if (track) {
      history.past.push(d);
      if (history.past.length > 50) history.past.shift();
      history.future = [];
    }
    update({ ...next, changed: Date.now(), revision: d.revision + 1, exported: d.exported }, tree.serial);
    reset();
    setView('edit');
  }
  function undo(redo = false) {
    const rec = (redo ? history.future : history.past).pop();
    if (rec) {
      (redo ? history.past : history.future).push(d);
      commit(rec, p, false);
    }
  }
  function mark(spans: Span[], c: Category, mode: Mode) {
    const tree = { ...p, serial: { ...p.serial } };
    const next = manual(tree, d, spans, c, mode);
    commit(next, tree);
  }
  function context(ctx: Context) {
    const m = hits.find((x) => key(x) === key(ctx.spans[0]!));
    applyAll(false);
    choose(m?.category ?? 'person');
    target(false);
    open(ctx);
    select('');
  }
  function jump(s: Span) {
    setView('edit');
    focusOn({ ...s });
    setPage(s.page);
  }
  useLayoutEffect(() => {
    if (!focus) return;
    const pageEl = box.current?.querySelector('[data-page="' + focus.page + '"]');
    pageEl?.scrollIntoView({ block: 'start' });
    const id = setTimeout(
      () => pageEl?.querySelector('.hot')?.scrollIntoView({ block: 'center', inline: 'nearest' }),
      130,
    );
    return () => clearTimeout(id);
  }, [focus]);
  function go(i: number) {
    if (i < 0 || i >= d.pages.length) return;
    box.current?.querySelector('[data-page="' + i + '"]')?.scrollIntoView({ block: 'start' });
    setPage(i);
  }
  const show = (i: number) => {
    if (matches.length) {
      const n = (i + matches.length) % matches.length;
      move(n);
      jump(matches[n]!);
    }
  };
  useEffect(() => {
    if (searching) input.current?.focus();
  }, [searching]);
  useEffect(() => {
    move(0);
    if (matches[0] && searching) jump(matches[0]);
  }, [matches, searching]);
  useLayoutEffect(() => {
    if (box.current) scale(Math.min(1.65, Math.max(0.25, (box.current.clientWidth - 68) / width(d))));
  }, [d.id]);
  useEffect(() => {
    if (view !== 'result' || preview?.entry === d) return;
    let live = true;
    produce(d, raster)
      .then((bytes) => {
        if (live) result({ entry: d, bytes });
      })
      .catch((e) => {
        if (live) fail(reason(e));
      });
    return () => {
      live = false;
    };
  }, [view, d, raster]);
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !popup) return;
    const position = () => {
      el.style.left = Math.max(8, Math.min(popup.x, innerWidth - el.offsetWidth - 12)) + 'px';
      el.style.top =
        Math.max(
          8,
          Math.min(
            innerHeight - el.offsetHeight - 12,
            popup.y + 8 + el.offsetHeight > innerHeight ? popup.y - el.offsetHeight - 33 : popup.y + 8,
          ),
        ) + 'px';
    };
    const outside = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) open(undefined);
    };
    position();
    el.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [popup]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') {
        reset();
        showSearch(false);
        draw(false);
        focusOn(undefined);
        return;
      }
      if (e.metaKey && e.key === 'f') {
        e.preventDefault();
        showSearch(true);
        input.current?.focus();
        return;
      }
      if ((e.target as HTMLElement).matches('input,textarea,select')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo(e.shiftKey);
      }
      if (selected && ['Delete', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        commit({ ...d, areas: d.areas.filter((a) => a.id !== selected) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const apply = (m: Mode) => {
    if (popup) mark(all && occurrences.length ? occurrences : popup.spans, category, m);
  };
  function changeProfile() {
    const tree = { ...p, serial: { ...p.serial } };
    const [next] = assign(tree, [{ ...d }], office, rules);
    if (next) propose({ p: tree, d: next });
  }
  function updateMask(a: Mask) {
    commit({ ...d, areas: [...d.areas.filter((m) => m.id !== a.id), a] });
    select(a.id);
  }
  const isResult = view === 'result',
    pending = isResult && preview?.entry !== d;
  return (
    <div className="mx-editor">
      <header className="mx-line mx-head">
        <button className="icon-btn" title={t('Zurück', 'Indietro', 'Back')} onClick={back}>
          <ArrowLeft />
        </button>
        <FileIcon format={d.format} />
        <div className="mx-title">
          <h2>{d.name}</h2>
          <small>
            {d.format} · {d.language} · {status}
          </small>
        </div>
        <button
          className="icon-btn push"
          disabled={!history.past.length}
          title={t('Rückgängig', 'Annulla', 'Undo') + ' ⌘Z'}
          onClick={() => undo()}
        >
          <Undo2 />
        </button>
        <button
          className="icon-btn"
          disabled={!history.future.length}
          title={t('Wiederholen', 'Ripeti', 'Redo') + ' ⇧⌘Z'}
          onClick={() => undo(true)}
        >
          <Redo2 />
        </button>
        <button className="secondary lilac" onClick={() => setRelease('ai')}>
          <Sparkles />
          {ai}
        </button>
        <button className="primary" onClick={() => setRelease('export')}>
          <Download />
          {exportLabel}
        </button>
      </header>
      <div className="mx-work">
        <section className="mx-stage">
          <div className="mx-tools">
            <div className="mx-line wrap">
              <div className="seg">
                <button
                  className={!area ? 'active' : ''}
                  onClick={() => {
                    draw(false);
                    setView('edit');
                  }}
                >
                  <MousePointer2 />
                  {t('Text markieren', 'Seleziona', 'Select text')}
                </button>
                <button
                  className={area ? 'active' : ''}
                  onClick={() => {
                    reset();
                    draw(true);
                    setView('edit');
                  }}
                >
                  <Square />
                  {t('Bereich schwärzen', 'Oscura area', 'Redact area')}
                </button>
              </div>
              <button title={searchLabel + ' ⌘F'} onClick={() => showSearch(!searching)}>
                <Search />
                {searchLabel}
              </button>
              <button
                className="icon-btn push"
                title={t('Fundstellen ein-/ausblenden', 'Mostra o nascondi risultati', 'Toggle findings')}
                onClick={() => toggle(!panel)}
              >
                <PanelRight />
              </button>
            </div>
            <div className="mx-line wrap">
              <button
                disabled={page === 0}
                onClick={() => go(page - 1)}
                title={t('Vorherige Seite', 'Pagina precedente', 'Previous page')}
              >
                <ChevronLeft />
              </button>
              <input
                key={page}
                className="mx-page"
                type="number"
                aria-label={t('Seite', 'Pagina', 'Page')}
                min={1}
                max={d.pages.length}
                defaultValue={page + 1}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') go(+e.currentTarget.value - 1);
                }}
              />{' '}
              / {d.pages.length}
              <button
                title={t('Weiter', 'Avanti', 'Next')}
                disabled={page === d.pages.length - 1}
                onClick={() => go(page + 1)}
              >
                <ChevronRight />
              </button>
              <Zoom d={d} zoom={zoom} set={scale} t={t} box={box} />
              <div className="seg push">
                {(['original', 'edit', 'result'] as const).map((v) => (
                  <button
                    key={v}
                    className={v === view ? 'active' : ''}
                    onClick={() => {
                      reset();
                      draw(false);
                      setView(v);
                    }}
                  >
                    {{ original, edit, result: out }[v]}
                  </button>
                ))}
              </div>
            </div>
            {searching && (
              <div className="mx-line wrap">
                <input
                  ref={input}
                  placeholder={searchLabel}
                  value={query}
                  onChange={(e) => change(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') show(pos + (e.shiftKey ? -1 : 1));
                  }}
                />
                {matches.length ? pos + 1 : 0}/{matches.length}
                <button title="←" onClick={() => show(pos - 1)}>
                  <ChevronLeft />
                </button>
                <button title="→" onClick={() => show(pos + 1)}>
                  <ChevronRight />
                </button>
                <label>
                  <input type="checkbox" checked={whole} onChange={(e) => words(e.target.checked)} />
                  {t('Ganze Wörter', 'Parole intere', 'Whole words')}
                </label>
                <label title={t('Groß-/Kleinschreibung', 'Maiuscole/minuscole', 'Case sensitive')}>
                  <input type="checkbox" checked={exact} onChange={(e) => match(e.target.checked)} />
                  Aa
                </label>
                {[false, true].map((many) => (
                  <button
                    className="secondary"
                    key={String(many)}
                    disabled={!matches[pos]}
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      context({ spans: many ? matches : [matches[pos]!], x: r.x, y: r.bottom });
                    }}
                  >
                    {many ? t('Alle', 'Tutti', 'All') : edit}
                  </button>
                ))}
                <button
                  onClick={() => {
                    showSearch(false);
                    focusOn(undefined);
                  }}
                >
                  <X />
                </button>
              </div>
            )}
            {(error || pending) && (
              <p role="alert">
                {error ? problem(error, t) : t('Ergebnis wird geprüft …', 'Verifica …', 'Checking…')}
              </p>
            )}
            {d.format === 'DOCX' && (
              <small>
                {t(
                  'Strukturansicht · Word kann anders umbrechen.',
                  'Vista struttura · Word può impaginare diversamente.',
                  'Structure view · Word may reflow.',
                )}
              </small>
            )}
          </div>
          <div
            className={'mx-sheets' + (pending ? ' waiting' : '')}
            ref={box}
            onScroll={(e) => {
              const el = e.currentTarget,
                top = el.getBoundingClientRect().top + el.clientHeight * 0.35;
              const current = Array.from(el.querySelectorAll<HTMLElement>('[data-page]')).find(
                (n) => n.getBoundingClientRect().bottom >= top,
              );
              if (current) setPage(Number(current.dataset.page));
            }}
          >
            <Pages
              d={d}
              t={t}
              bytes={isResult && preview?.entry === d ? preview.bytes : d.raw}
              zoom={zoom}
              marks={view === 'edit' ? hits : undefined}
              area={area}
              selected={selected}
              highlight={view === 'edit' ? focus : undefined}
              select={view === 'edit' ? context : undefined}
              selectArea={select}
              update={view === 'edit' ? updateMask : undefined}
              error={fail}
            />
          </div>
        </section>
        {panel && (
          <aside className="mx-inspector stack">
            <div className="mx-line">
              <h2>
                {t('Fundstellen', 'Risultati', 'Findings')} <small>{hits.length}</small>
              </h2>
              <button className="push" title={searchLabel} onClick={() => showSearch(true)}>
                <Search />
              </button>
            </div>
            <div className="mx-counts">
              {modes.map((m) => (
                <button
                  key={m}
                  className={m + (filter === m ? ' selected' : '')}
                  onClick={() => filterBy(filter === m ? undefined : m)}
                >
                  <strong>{countBy(hits, m)}</strong>
                  {m === 'alias'
                    ? t('Pseudonyme', 'Pseudonimi', 'Aliases')
                    : m === 'redact'
                      ? t('Geschwärzt', 'Oscurati', 'Redacted')
                      : t('Sichtbar', 'Visibili', 'Visible')}
                </button>
              ))}
            </div>
            <input
              placeholder={t('Fundstellen filtern', 'Filtra risultati', 'Filter findings')}
              value={q}
              onChange={(e) => find(e.target.value)}
            />
            <select value={cat} onChange={(e) => byCategory(e.target.value)}>
              <option value="">{t('Alle Kategorien', 'Tutte le categorie', 'All categories')}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryName(c, t)}
                </option>
              ))}
            </select>
            {cat && (
              <button
                className="secondary"
                disabled={!shown.length}
                onClick={(e) => context({ spans: shown, x: e.clientX, y: e.clientY })}
              >
                {edit} · {shown.length}
              </button>
            )}
            <button className="subtle" onClick={changeProfile}>
              {t('Aktuelles Profil anwenden …', 'Applica profilo corrente …', 'Apply current profile…')}
            </button>
            <div className="mx-hit-list">
              {Array.from(groups).map(([id, list]) => {
                const m = list[0]!;
                return (
                  <div key={id} className="mx-hit">
                    <div className="mx-line">
                      <button onClick={() => jump(m)}>
                        <b>{m.text}</b>
                      </button>
                      <span className="push">{list.length}×</span>
                    </div>
                    <small>
                      {categoryName(m.category, t)} · {source(m.origin, t)}{' '}
                      {m.mode === 'alias' ? '· [' + m.entity.alias + ']' : ''}
                    </small>
                    {list.length > 1 && (
                      <details>
                        <summary>{t('Vorkommen', 'Occorrenze', 'Occurrences')}</summary>
                        {list.map((h, i) => (
                          <div className="mx-line" key={h.key}>
                            <button onClick={() => jump(h)}>
                              #{i + 1} · {source(h.origin, t)}
                            </button>
                            <button
                              className="subtle push"
                              onClick={(e) => context({ spans: [h], x: e.clientX, y: e.clientY })}
                            >
                              {edit}
                            </button>
                          </div>
                        ))}
                      </details>
                    )}
                    {m.origin === 'area' ? (
                      <button className="subtle" onClick={() => select(m.entity.id)}>
                        {t('Bereich wählen', 'Seleziona area', 'Select area')}
                      </button>
                    ) : (
                      <div className="mx-modes">
                        {modes.map((k) => (
                          <button
                            key={k}
                            aria-pressed={k === m.mode}
                            className={k === m.mode ? k : ''}
                            onClick={() => mark(list, m.category, k)}
                          >
                            {k === 'alias'
                              ? t('Pseudonym', 'Pseudonimo', 'Alias')
                              : k === 'keep'
                                ? t('Sichtbar', 'Visibile', 'Visible')
                                : description(k, t)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>
      {popup && (
        <div role="dialog" tabIndex={-1} className="mx-pop stack" ref={pop}>
          <b>{popup.spans.length > 1 ? popup.spans.length + ' ×' : value}</b>
          <select
            aria-label={t('Kategorie', 'Categoria', 'Category')}
            value={category}
            onChange={(e) => choose(e.target.value as Category)}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryName(c, t)}
              </option>
            ))}
          </select>
          {popup.spans.length === 1 && (
            <label className="mx-setting">
              <input
                type="checkbox"
                disabled={!occurrences.length}
                checked={all}
                onChange={(e) => applyAll(e.target.checked)}
              />
              <span>
                {t(
                  'Auf alle Vorkommen im Dokument anwenden',
                  'Applica a tutto il documento',
                  'Apply to all occurrences in this document',
                )}{' '}
                ({occurrences.length})
              </span>
            </label>
          )}
          {modes.map((m) => (
            <button key={m} className={m === 'alias' ? 'primary' : 'secondary'} onClick={() => apply(m)}>
              {m === 'redact' && <Highlighter />}
              {m === 'keep' ? t('Sichtbar lassen', 'Lascia visibile', 'Keep visible') : description(m, t)}
            </button>
          ))}
          {popup.spans.length === 1 && value.length <= 100 && (
            <>
              <select value={String(dest || p.single)} onChange={(e) => target(e.target.value === 'true')}>
                <option value="true">{t('Globale Bibliothek', 'Biblioteca globale', 'Global library')}</option>
                {!p.single && <option value="false">{p.name}</option>}
              </select>
              <button
                className="subtle"
                onClick={() => {
                  if (library({ name: value, category, id: uuid() }, dest || p.single)) reset();
                  else fail('conflict');
                }}
              >
                {t('Zur Bibliothek hinzufügen', 'Aggiungi alla biblioteca', 'Add to library')}
              </button>
            </>
          )}
        </div>
      )}
      {release === 'ai' && <AI d={d} t={t} close={() => setRelease('')} />}
      {release === 'export' && (
        <Export
          d={d}
          t={t}
          initial={raster}
          preview={preview}
          close={() => setRelease('')}
          saved={() => {
            saved();
            setRelease('');
          }}
          jump={(s) => {
            setRelease('');
            jump(s);
          }}
        />
      )}
      {proposal && (
        <Popup t={t} title={t('Auswirkungen', 'Modifiche', 'Impact')} close={() => propose(undefined)}>
          {modes.map((m) => (
            <div className="mx-line" key={m}>
              {description(m, t)}
              <b className="push">
                {countBy(hits, m)} → {countBy(effective(proposal.d), m)}
              </b>
            </div>
          ))}
          <button
            className="primary"
            onClick={() => {
              commit(proposal.d, proposal.p);
              propose(undefined);
            }}
          >
            {t('Nur dieses Dokument aktualisieren', 'Aggiorna solo questo documento', 'Update this document only')}
          </button>
        </Popup>
      )}
    </div>
  );
}

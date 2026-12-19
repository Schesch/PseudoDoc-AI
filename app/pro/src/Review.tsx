import { desktop } from './desktop';
import { useLayoutEffect, useEffect, useMemo, useRef, useState, type PointerEvent as PointerEvt, type ReactNode } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Building2,
  Banknote,
  Hash,
  Landmark,
  Mail,
  MapPin,
  ScanText,
  UserRound,
  Rows3,
  Sparkles,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Highlighter,
  Link2,
  Lock,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Search,
  Share2,
  Square,
  Tag,
  Trash2,
  Undo2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { geometry, cssFont, plan, widthOf } from './layout';
import {
  detach,
  findTerm,
  hitsFor,
  placeholder,
  recategorized,
  resolveSuggestion,
  rewind,
  strictest,
  suggestions,
  type Snap,
  type Suggestion,
} from './recognition';
import { AiRelease, FileRelease, Residuals } from './Release';
import { CategoryRedact } from './Categories';
import { keyLabel, FileIcon } from './ui';
import { markMatches, searchText, searchable } from './text-search';
import { TextSearch, useTextSearch } from './TextSearch';
import { ResultPage } from './Sheet';
import { bulkPlan, effective, emit, fileHits, fileText, redactCategories, residuals, tallies } from './output';
import {
  SEP,
  allInDocument,
  plural,
  quote,
  categories,
  categoryName,
  categoryShort,
  modeName,
  roleName,
  roles,
  sourceName,
  uuid,
  type Area,
  type Category,
  type Doc,
  type Entity,
  type Finding,
  type FileNames,
  type Hit,
  type Mode,
  type Page,
  type Project,
  type Role,
  type Term,
  type Translate,
} from './types';
interface History {
  past: Snap[];
  future: Snap[];
}
interface Props {
  doc: Doc;
  p: Project;
  office: Term[];
  t: Translate;
  change: (fn: (p: Project) => Project) => void;
  save: (d: Doc, h: Hit[]) => void;
  back: () => void;
  backLabel: string;
  /** Übrige offene Mappen (Rückführung erkennt Platzhalter, die auch dort herausgegeben wurden). */
  others: Project[];
}
/** Rückgängig umfasst die Entscheidungen aller Dokumente der Mappe (Zusammenführen wirkt mappenweit). */
const modeIcon = (m: Mode) => (m === 'alias' ? <Tag /> : m === 'redact' ? <Highlighter /> : <Eye />);
/** Zeichen eines PDF-Bereichs anhand derselben Geometrie wie der Export. */
function coveredByGeometry(page: Page, a: Pick<Area, 'x' | 'y' | 'w' | 'h'>) {
  const W = page.geometry?.width ?? 595,
    H = page.geometry?.height ?? 740;
  const ax = a.x * W,
    ay = a.y * H,
    aw = a.w * W,
    ah = a.h * H;
  const out: number[] = [];
  let offset = 0;
  for (const [i, line] of page.lines.entries()) {
    const row = geometry(page, i);
    if (row.y + row.size * 0.2 > ay && row.y - row.size * 0.8 < ay + ah)
      for (let c = 0; c < line.length; c++) {
        const x0 = row.x + widthOf(line.slice(0, c), row.font, row.size),
          x1 = row.x + widthOf(line.slice(0, c + 1), row.font, row.size);
        // Jedes Zeichen, das den Bereich berührt, wird entfernt; so liegt kein Text teilweise unter dem Balken.
        if (x1 > ax && x0 < ax + aw) out.push(offset + c);
      }
    offset += line.length + 1;
  }
  return out;
}
function ranges(indices: number[], body: string, trim = true) {
  const sorted = [...new Set(indices)].sort((a, b) => a - b),
    out: { start: number; end: number }[] = [];
  for (const i of sorted) {
    if (body[i] === '\n' || i >= body.length) continue;
    const last = out.at(-1);
    if (last && last.end === i) last.end = i + 1;
    else out.push({ start: i, end: i + 1 });
  }
  return out
    .map((r) => {
      if (!trim) return r;
      while (r.start < r.end && /\s/.test(body[r.start]!)) r.start++;
      while (r.end > r.start && /\s/.test(body[r.end - 1]!)) r.end--;
      return r;
    })
    .filter((r) => r.end > r.start);
}
const categoryIcon = {
  person: UserRound, org: Building2, place: MapPin, contact: Mail, id: Hash, tax: Rows3,
  bank: Landmark, date: CalendarDays, amount: Banknote, other: ScanText,
};
// Der Verlauf gehört zur offenen Mappe. Beim Dokumentwechsel werden nur Werkzeuge und Ansicht zurückgesetzt.
export function Review(props: Props) {
  const history = useRef<History>({ past: [], future: [] }).current;
  return <Editor key={props.doc.id} history={history} {...props} />;
}
function Editor({ history, doc, p, office, t, change, save, back, backLabel, others }: Props & { history: History }) {
  const [page, setPage] = useState(0),
    [view, setView] = useState<'edit' | 'result' | 'original'>('edit'),
    [tool, setTool] = useState<'select' | 'area'>('select'),
    [zoom, setZoom] = useState(1),
    [panel, setPanel] = useState(true);
  const [modeFilter, setModeFilter] = useState<Mode | 'all'>('all'),
    [filter, setFilter] = useState<Category | 'all'>('all'),
    [expanded, setExpanded] = useState('');
  const [pop, setPop] = useState<{ key: string; left: number; top: number } | null>(null),
    [note, setNote] = useState(0),
    [tipsOpen, setTipsOpen] = useState(false),
    [sel, setSel] = useState<{ start: number; end: number; left: number; top: number } | null>(null),
    [partyMenu, setPartyMenu] = useState(false),
    [assigned, setAssigned] = useState<Entity | null>(null),
    [areaPop, setAreaPop] = useState<{ id: string; left: number; top: number } | null>(null),
    [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null),
    [release, setRelease] = useState<'file' | 'ai' | null>(null),
    [catsOpen, setCatsOpen] = useState(false);
  const [, bump] = useState(0);
  const well = useRef<HTMLDivElement>(null),
    sheetRef = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => hitsFor(doc, p, office), [doc, p, office]),
    local = hits.filter((h) => h.page === page);
  // Paket 3: Ergebnisansicht zeigt die Datei für Dritte.
  const out = useMemo(() => fileHits(doc, hits, p), [doc, hits, p]),
    outLocal = out.filter((h) => h.page === page);
  const search = useTextSearch(p, doc, hits, office, setPage);
  function openSearch(term = '') {
    setPanel(true);
    setView('edit');
    setTool('select');
    setPop(null);
    setSel(null);
    setAreaPop(null);
    setPartyMenu(false);
    setAssigned(null);
    setFilter('all');
    setModeFilter('all');
    search.show(term);
  }
  const pg = doc.pages[page],
    body = pg?.lines.join('\n') ?? '';
  const areas = doc.areas ?? [],
    pageAreas = areas.filter((a) => a.page === page);
  const layout = useMemo(() => {
    if (!pg || doc.format !== 'PDF' || !doc.protectedExport) return { sheet: null, failed: false };
    try {
      return { sheet: plan(pg, outLocal, pageAreas), failed: false };
    } catch {
      return { sheet: null, failed: true };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pg, doc.format, doc.protectedExport, hits, page, doc.areas]);
  const modelsMissing = !!doc.imported && (!p.models.length || !p.models.every((m) => doc.modelResults?.[m]?.length === doc.pages.length));
  const noAiText = desktop && (modelsMissing || !doc.attached || doc.pages.some(pg => pg.scan) ||
    !doc.pages.some(pg => pg.lines.some(line => line.trim())));
  // Freigabe hängt am Layout aller Seiten, nicht nur der angezeigten.
  const allFit = useMemo(() => {
    if (doc.format !== 'PDF' || !doc.protectedExport) return true;
    return doc.pages.every((pgx, i) => {
      try {
        plan(pgx, out.filter((h) => h.page === i), areas.filter((a) => a.page === i));
        return true;
      } catch {
        return false;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, out]);
  const enabled = doc.protectedExport && allFit && doc.attached && !modelsMissing;
  const reason = !allFit
    ? t(
        'Ein Platzhalter passt nicht in die Zeile. Wählen Sie einen kürzeren Platzhalter oder schwärzen Sie die Stelle.',
        'Un segnaposto non entra nella riga. Scegli un segnaposto più breve oppure oscura il testo.',
        'A placeholder does not fit the line. Choose a shorter one or redact the passage.',
      )
    : !doc.protectedExport
      ? t(
          'Dieses Layout kann nicht unabhängig geprüft werden. Die Datei-Weitergabe ist gesperrt.',
          'Questo layout non può essere verificato. La condivisione del file è bloccata.',
          'This layout cannot be verified independently. File sharing is blocked.',
        )
      : t(
          'Für diese Datei liegt noch keine vollständige Erkennung vor. Die Datei-Weitergabe ist gesperrt.',
          'Il riconoscimento di questo file non è completo. La condivisione del file è bloccata.',
          'Recognition for this file is incomplete. File sharing is blocked.',
        );
  // H1/HOCH-2: Was mit Platzhaltern angezeigt wird, kann das Gerät verlassen (Kopieren, Ziehen, Datei). Die dabei
  // ersetzten Stellen werden festgehalten, ohne auf eine bestimmte Bedienhandlung angewiesen zu sein.
  const showing = release === 'ai' ? 'ai' : release === 'file' || view === 'result' ? 'file' : null;
  useEffect(() => {
    if (!showing || emit(p, doc, hits, showing) === p) return;
    change((pr) => emit(pr, doc, hitsFor(doc, pr, office), showing));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing, hits, p.aiDates, doc.fileNames]);
  // Verlauf (Rückgängig/Wiederholen) über Dokumententscheidungen und Parteien.
  const snapshot = (): Snap => ({
    docs: p.docs,
    entities: p.entities,
    dismissed: p.dismissed,
    register: p.register,
    emitted: p.emitted,
    aiDates: p.aiDates,
  });
  const apply = (s: Snap) => change((pr) => rewind(pr, s));
  const commit = (fn: (pr: Project) => Project) => {
    history.past.push(snapshot());
    if (history.past.length > 100) history.past.shift();
    history.future = [];
    setNote(0);
    change(fn);
    bump((n) => n + 1);
  };
  const undo = () => {
    const s = history.past.pop();
    if (!s) return;
    history.future.push(snapshot());
    setNote(0);
    apply(s);
    bump((n) => n + 1);
  };
  const redo = () => {
    const s = history.future.pop();
    if (!s) return;
    history.past.push(snapshot());
    setNote(0);
    apply(s);
    bump((n) => n + 1);
  };
  const onDoc = (fn: (d: Doc) => Doc) => (pr: Project) => ({
    ...pr,
    docs: pr.docs.map((d) => (d.id === doc.id ? fn(d) : d)),
  });
  const setNames = (fileNames: FileNames) => {
    if ((doc.fileNames ?? 'redact') !== fileNames) commit(onDoc((d) => ({ ...d, fileNames })));
  };
  const ofEntity = (id: string) => hits.filter((h) => h.entity.id === id);
  const without = <T,>(rec: Record<string, T> | undefined, drop: (k: string) => boolean) =>
    Object.fromEntries(Object.entries(rec ?? {}).filter(([k]) => !drop(k)));
  /** Paket 2: Mehrfachänderungen mit kurzer Meldung und Rückgängig. */
  const notify = (n: number) => n > 1 && setNote(n);
  /** Einzelne Stelle (Schloss). */
  const decide = (h: Hit, mode: Mode) => commit(onDoc((d) => ({ ...d, choices: { ...d.choices, [h.key]: mode } })));
  /** Dokumentvorgabe dieser Partei; ersetzt ihre Einzelentscheidungen im Dokument. */
  function applyDoc(id: string, mode: Mode) {
    const own = ofEntity(id),
      keys = new Set(own.map((x) => x.key));
    commit(
      onDoc((d) => ({
        ...d,
        partyModes: { ...d.partyModes, [id]: mode },
        choices: without(d.choices, (k) => keys.has(k)),
      })),
    );
    notify(own.filter((h) => h.mode !== mode).length);
  }
  /** Mappenvorgabe; dieses Dokument folgt ihr, andere Dokumente behalten ihre eigenen Vorgaben. */
  function applyFolder(id: string, mode: Mode) {
    const own = ofEntity(id),
      keys = new Set(own.map((x) => x.key));
    commit((pr) =>
      onDoc((d) => ({
        ...d,
        partyModes: without(d.partyModes, (k) => k === id),
        choices: without(d.choices, (k) => keys.has(k)),
      }))({ ...pr, entities: pr.entities.map((e) => (e.id === id ? { ...e, mode, managed: true } : e)) }),
    );
    notify(own.filter((h) => h.mode !== mode).length);
  }
  function recategorize(h: Hit, category: Category) {
    const own = ofEntity(h.entity.id);
    commit(onDoc((d) => recategorized(d, own, category)));
    notify(own.length);
    setPop(null);
  }
  const updateEntity = (id: string, patch: Partial<Entity>) =>
    commit((pr) => ({ ...pr, entities: pr.entities.map((e) => (e.id === id ? { ...e, ...patch, managed: true } : e)) }));
  /**
   * B3/Paket 2: Sammeländerung je Kategorie in diesem Dokument. Einzelentscheidungen bleiben stehen,
   * Parteien aus einem Bibliothekseintrag „Nie verändern“ werden übersprungen.
   */
  function bulk(c: Category, mode: Mode) {
    const { ids } = bulkPlan(hits, c);
    commit(onDoc((d) => ({ ...d, partyModes: { ...d.partyModes, ...Object.fromEntries(ids.map((id) => [id, mode])) } })));
    notify(hits.filter((h) => h.category === c && ids.includes(h.entity.id) && !h.explicit && h.mode !== mode).length);
  }
  function markText(start: number, end: number, mode: 'redact' | 'alias' = 'redact') {
    const exact = local.find((h) => h.start === start && h.end === end);
    if (exact) {
      if (!exact.sources.includes('area')) decide(exact, mode);
      return;
    }
    const key = [page, start, end, 'other'].join('/');
    const text = body.slice(start, end);
    commit((pr) => markMatches(pr, [{ docId: doc.id, page, start, end, text, key, status: 'open' }], mode));
  }
  const everywhere = (text: string) =>
    doc.pages.flatMap((pgx, i) => findTerm(pgx.lines.join('\n'), text).map((s) => ({ page: i, ...s })));
  /** Paket 4: nur Vorkommen, die nicht schon vollständig in einer wirksamen Markierung liegen. */
  const openSpots = (text: string) =>
    everywhere(text).filter(
      (s) => !hits.some((h) => h.page === s.page && h.start <= s.start && h.end >= s.end && h.mode !== 'keep'),
    );
  /** Paket 4: Stellen einer Partei zuordnen; sie erhalten deren Modus und Platzhalter. */
  function assign(spans: { page: number; start: number; end: number }[], e: Entity) {
    const manual: Record<string, Finding> = {};
    for (const x of spans) {
      const text = doc.pages[x.page]!.lines.join('\n').slice(x.start, x.end);
      manual[[x.page, x.start, x.end, e.category].join('/')] = {
        start: x.start,
        end: x.end,
        text,
        category: e.category,
        sources: ['manual'],
        party: e.id,
      };
    }
    commit(onDoc((d) => ({ ...d, manual: { ...d.manual, ...manual } })));
    notify(spans.length);
  }
  // B1: Zuordnungsvorschläge, soweit sie dieses Dokument betreffen.
  const tips = useMemo(() => {
    const ids = new Set(hits.map((h) => h.entity.id));
    const open = (surname: string) =>
      doc.pages.some((pgx, i) =>
        findTerm(pgx.lines.join('\n'), surname).some(
          (s) => !hits.some((h) => h.page === i && h.start <= s.start && h.end >= s.end),
        ),
      );
    return suggestions(p, office).filter((s) => (s.kind === 'merge' ? ids.has(s.a.id) || ids.has(s.b.id) : open(s.surname)));
  }, [hits, p, office, doc.pages]);
  function act(s: Suggestion, how: 'yes' | 'no', target?: Entity) {
    commit((pr) => resolveSuggestion(pr, s, how === 'yes', target, office));
    if (how === 'yes') notify(s.kind === 'merge' ? ofEntity(s.b.id).length + ofEntity(s.a.id).length : openSpots(s.surname).length);
  }
  function splitVariant(e: Entity, name: string) {
    // MITTEL-1: Die abgetrennte Schreibweise behält Modus und Dokumentvorgaben der bisherigen Partei.
    commit((pr) => detach(pr, pr.entities.find((x) => x.id === e.id) ?? e, [name]));
  }
  // Bereiche zeichnen (A4).
  const point = (e: PointerEvt) => {
    const r = sheetRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };
  function domCovered(rect: { x: number; y: number; w: number; h: number }) {
    const box = sheetRef.current!.getBoundingClientRect();
    const L = box.left + rect.x * box.width,
      T = box.top + rect.y * box.height,
      R = L + rect.w * box.width,
      B = T + rect.h * box.height;
    const out: number[] = [];
    sheetRef.current!.querySelectorAll<HTMLElement>('[data-start]').forEach((el) => {
      const base = Number(el.dataset.start),
        walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let offset = 0,
        node: Node | null;
      while ((node = walker.nextNode())) {
        const len = node.textContent!.length;
        for (let i = 0; i < len; i++) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + 1);
          const b = r.getBoundingClientRect();
          // Jedes berührte Zeichen gehört zum Bereich (wie bei PDF).
          if (b.width && b.right > L && b.left < R && b.bottom > T && b.top < B) out.push(base + offset + i);
        }
        offset += len;
      }
    });
    return out;
  }
  function addArea(rect: Pick<Area, 'x' | 'y' | 'w' | 'h'>) {
    const manual = { ...doc.manual }, keys: string[] = [];
    const idx = doc.format === 'PDF' ? coveredByGeometry(pg!, rect) : domCovered(rect);
    // Die Fläche erzwingt die Entfernung schon durch die Quelle „area“. Frühere Entscheidungen
    // zur gleichen Textspanne bleiben für den Fall erhalten, dass die Fläche später entfällt.
    for (const r of ranges(idx, body, doc.format !== 'PDF')) {
      const key = [page, r.start, r.end, 'other'].join('/');
      const prior = manual[key];
      manual[key] = prior?.sources.includes('manual')
        ? { ...prior, sources: ['manual', 'area'] }
        : { ...r, text: body.slice(r.start, r.end), category: 'other', sources: ['area'] };
      keys.push(key);
    }
    const area = { id: uuid(), page, ...rect, keys };
    commit(onDoc((d) => ({ ...d, manual, areas: [...(d.areas ?? []), area] })));
    return area;
  }
  function removeArea(id: string) {
    const a = areas.find((x) => x.id === id);
    if (!a) return;
    const remaining = areas.filter((other) => other.id !== id);
    const shared = new Set(remaining.flatMap((other) => other.keys));
    const manual = { ...doc.manual };
    for (const k of a.keys) {
      if (shared.has(k)) continue;
      const mark = manual[k];
      if (mark?.sources.includes('manual')) manual[k] = { ...mark, sources: ['manual'] };
      else delete manual[k];
    }
    commit(onDoc((d) => ({ ...d, areas: remaining, manual })));
    setAreaPop(null);
  }
  const placeAt = (el: Element) => {
    const r = el.getBoundingClientRect(),
      w = well.current!.getBoundingClientRect();
    return {
      left: Math.max(8, Math.min(r.left - w.left + well.current!.scrollLeft, w.width - 300)),
      top: r.bottom - w.top + well.current!.scrollTop + 8,
    };
  };
  useLayoutEffect(() => {
    setPop(null);
    setSel(null);
    setAreaPop(null);
    setDraft(null);
    setAssigned(null);
    setPartyMenu(false);
  }, [page, view, tool, zoom]);
  // Die Karte bleibt auch am rechten und unteren Rand der sichtbaren Papierfläche erreichbar.
  useLayoutEffect(() => {
    const host = well.current;
    const card = host?.querySelector<HTMLElement>('.hit-card, .sel-bar');
    const anchor = pop ?? sel ?? areaPop;
    if (!host || !card || !anchor) return;
    const fit = () => {
      const bound = (x: number, min: number, space: number) => Math.max(min + 8, Math.min(x, min + space - 8));
      card.style.left = bound(anchor.left, host.scrollLeft, host.clientWidth - card.offsetWidth) + 'px';
      const above = anchor.top - card.offsetHeight - 42;
      const useAbove = anchor.top + card.offsetHeight > host.scrollTop + host.clientHeight - 8 &&
        above >= host.scrollTop + 8;
      card.style.top = bound(useAbove ? above : anchor.top, host.scrollTop, host.clientHeight - card.offsetHeight) + 'px';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    observer.observe(host);
    return () => observer.disconnect();
  }, [pop, sel, areaPop]);
  useEffect(() => {
    if (!search.active) well.current?.scrollTo(0, 0);
  }, [page]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (release || document.querySelector('dialog[open]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openSearch(sel ? body.slice(sel.start, sel.end).trim() : search.query);
        return;
      }
      if (e.key === 'Escape') {
        if (!pop && !sel && !areaPop && !draft && search.active) search.close();
        setTool('select');
        if (pop) {
          const opener = pop.key;
          setTimeout(() => sheetRef.current?.querySelector<HTMLElement>('[data-keys~="' + CSS.escape(opener) + '"]')?.focus(), 30);
        }
        setPop(null);
        setSel(null);
        setAreaPop(null);
        setDraft(null);
      }
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select')) return;
      // Paket 8: F8 / Umschalt+F8 springen über alle Seiten zur nächsten bzw. vorherigen Fundstelle.
      if (e.key === 'F8' && hits.length) {
        e.preventDefault();
        const order = [...hits].sort((a, b) => a.page - b.page || a.start - b.start);
        const at = pop?.key ?? target.dataset?.key;
        const i = order.findIndex((h) => h.key === at);
        const next = order[(i < 0 ? (e.shiftKey ? order.length - 1 : 0) : i + (e.shiftKey ? order.length - 1 : 1)) % order.length]!;
        setView('edit');
        setTool('select');
        setPage(next.page);
        setTimeout(() => {
          const el = sheetRef.current?.querySelector<HTMLElement>('[data-keys~="' + CSS.escape(next.key) + '"]');
          if (!el) return;
          el.focus();
          el.scrollIntoView({ block: 'center' });
          setPop({ key: next.key, ...placeAt(el) });
        }, 60);
        return;
      }
      const chosen = hits.find((h) => h.key === (target.dataset?.key ?? (target.closest('.hit-card') ? pop?.key : undefined)));
      if (chosen && !chosen.sources.includes('area') && ['1', '2', '3'].includes(e.key) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        decide(chosen, (['alias', 'redact', 'keep'] as Mode[])[Number(e.key) - 1]!);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const pick = () => {
    if (tool !== 'select') return;
    const s = window.getSelection();
    if (!s || !s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0);
    const get = (node: Node) =>
      (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>('[data-start]');
    const a = get(r.startContainer),
      b = get(r.endContainer);
    if (!a || !b || !sheetRef.current?.contains(a) || !sheetRef.current.contains(b)) return;
    const offset = (line: HTMLElement, node: Node, index: number) => {
      const prefix = document.createRange();
      prefix.selectNodeContents(line);
      prefix.setEnd(node, index);
      return Number(line.dataset.start) + prefix.toString().length;
    };
    let start = offset(a, r.startContainer, r.startOffset),
      end = offset(b, r.endContainer, r.endOffset);
    while (start < end && /\s/.test(body[start]!)) start++;
    while (end > start && /\s/.test(body[end - 1]!)) end--;
    if (end > start && end - start <= 600 && body.slice(start, end).trim()) {
      const box = r.getBoundingClientRect(),
        w = well.current!.getBoundingClientRect();
      setPop(null);
      setPartyMenu(false);
      setAssigned(null);
      setAreaPop(null);
      setSel({
        start,
        end,
        left: Math.max(8, box.left - w.left + well.current!.scrollLeft),
        top: box.bottom - w.top + well.current!.scrollTop + 8,
      });
    }
  };
  function markedParts(base: number, line: string) {
    const last = base + line.length;
    const on = local.filter((h) => h.start < last && h.end > base),
      lit = pageSpots.filter((s) => s.start < last && s.end > base),
      breaks = [
        ...new Set([
          base,
          last,
          ...on.flatMap((h) => [Math.max(base, h.start), Math.min(last, h.end)]),
          ...lit.flatMap((s) => [Math.max(base, s.start), Math.min(last, s.end)]),
        ]),
      ].sort((a, b) => a - b);
    return breaks.slice(0, -1).map((x, k) => {
      // M4: verschachtelte Stellen erhalten ihr eigenes Element; alle überdeckenden Schlüssel stehen in data-keys.
      const covering = on.filter((v) => v.start <= x && v.end > x).sort((a, b) => a.end - a.start - (b.end - b.start)),
        h = covering[0],
        txt = body.slice(x, breaks[k + 1]),
        sp = lit.find((s) => s.start <= x && s.end > x),
        spotClass = sp ? ' spot' + (sp === currentSpot ? ' current' : '') : '';
      const head = covering.some((v) => x === Math.max(base, v.start)),
        shown = h ? (eff.get(h.key)?.mode ?? h.mode) : 'keep';
      return h ? (
        <mark
          key={x}
          data-key={h.key}
          data-keys={covering.map((v) => v.key).join(' ')}
          tabIndex={head && tool === 'select' ? 0 : -1}
          role={head ? 'button' : undefined}
          aria-label={head ? h.text + ', ' + categoryName(h.category, t) + ', ' + modeName(shown, t) : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSel(null);
              setAreaPop(null);
              setPop({ key: h.key, ...placeAt(e.currentTarget) });
            }
          }}
          className={
            h.category +
            ' mode-' +
            shown +
            (h.key === pop?.key ? ' marked' : '') +
            (filter !== 'all' && h.category !== filter ? ' dim' : '') +
            spotClass
          }
          onClick={(e) => {
            if (tool !== 'select' || !window.getSelection()?.isCollapsed) return;
            setSel(null);
            setAreaPop(null);
            setPop({ key: h.key, ...placeAt(e.currentTarget) });
          }}
        >
          {txt}
        </mark>
      ) : (
        <span key={x} className={spotClass.trim() || undefined}>
          {txt}
        </span>
      );
    });
  }
  // Fundstellenliste, gruppiert nach Partei (U1).
  const groups = useMemo(() => {
    const map = new Map<string, { id: string; entity: Entity; hits: Hit[]; area: boolean }>();
    for (const h of hits) {
      const area = h.sources.includes('area'),
        id = area ? 'area' : h.entity.id;
      const g = map.get(id) ?? { id, entity: h.entity, hits: [], area };
      g.hits.push(h);
      map.set(id, g);
    }
    return [...map.values()];
  }, [hits]);
  const currentSpot = search.current, pageSpots = search.local.filter((x) => x.page === page);
  const eff = useMemo(() => effective(hits), [hits]);
  const shown = groups.filter((g) =>
    g.hits.some((h) => (filter === 'all' || h.category === filter) &&
      (modeFilter === 'all' || eff.get(h.key)?.mode === modeFilter)));
  const present = categories.filter((c) => hits.some((h) => h.category === c));
  const sums = useMemo(() => tallies(view === 'result' ? out : hits), [view, out, hits]);
  const { leaks, kept } = useMemo(() => residuals(fileText(doc, out), out, p), [doc, out, p]);
  const protectedCount = (c: Category) => bulkPlan(hits, c).explicit;
  const neverCount = (c: Category) => bulkPlan(hits, c).never;
  useEffect(() => {
    if (pop) requestAnimationFrame(() => document.querySelector<HTMLElement>('.hit-card .mode-seg button.selected, .hit-card .mode-seg button')?.focus());
  }, [pop?.key]);
  useEffect(() => {
    requestAnimationFrame(() =>
      sheetRef.current?.querySelector('.spot.current')?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
    );
  }, [currentSpot?.key, page, search.query, search.active]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(0), 6000);
    return () => clearTimeout(timer);
  }, [note]);
  const focus = pop ? hits.find((h) => h.key === pop.key) : undefined;
  const focusArea = areaPop ? areas.find((a) => a.id === areaPop.id) : undefined;
  const W = pg?.geometry?.width ?? 595,
    H = pg?.geometry?.height ?? 740;
  let position = 0;
  /** Paket 8: Gruppentitel in der im Dokument häufigsten Schreibweise. */
  const spelling = (list: Hit[]) => {
    const n = new Map<string, number>();
    for (const h of list) n.set(h.text.replace(/\s+/g, ' '), (n.get(h.text.replace(/\s+/g, ' ')) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  };
  const groupMode = (g: { hits: Hit[] }) =>
    g.hits.every((h) => h.mode === g.hits[0]!.mode) ? g.hits[0]!.mode : null;
  const setGroup = (g: { entity: Entity }, mode: Mode) => applyDoc(g.entity.id, mode);
  function showSpots(name: string) {
    setRelease(null);
    openSearch(name);
  }
  const tipView = (s: Suggestion): ReactNode =>
    s.kind === 'merge' ? (
      <div className="tip" key={s.key}>
        <Link2 />
        <div>
          <b>{t('Dieselbe Partei?', 'Stessa parte?', 'Same party?')}</b>
          <small>
            {s.a.names[0]} ({modeName(s.a.mode, t)})
            {SEP}
            {s.b.names[0]} ({modeName(s.b.mode, t)})
          </small>
          {s.a.mode !== s.b.mode && (
            <small>
              {t('Danach', 'Dopo', 'Afterwards')}: {modeName(strictest(s.a.mode, s.b.mode), t)}
            </small>
          )}
          <div className="tip-actions">
            <button className="secondary" onClick={() => act(s, 'yes')}>
              {t('Zusammenführen', 'Unisci', 'Merge')}
            </button>
            <button className="link-button" onClick={() => act(s, 'no')}>
              {t('Verschieden', 'Diverse', 'Different')}
            </button>
          </div>
        </div>
      </div>
    ) : (
      <div className="tip" key={s.key}>
        <Search />
        <div>
          <b>
            {quote(s.surname, t)} {s.count}× {t('ohne Vornamen', 'senza nome di battesimo', 'without first name')}
          </b>
          {s.candidates.length > 1 && (
            <small>
              {t(
                'Mehrere Personen tragen diesen Nachnamen.',
                'Più persone hanno questo cognome.',
                'Several people share this surname.',
              )}
            </small>
          )}
          <div className="tip-actions">
            {s.candidates.map((c) => (
              <button className="secondary" key={c.id} onClick={() => act(s, 'yes', c)}>
                {c.names[0]}
              </button>
            ))}
            <button className="link-button" onClick={() => act(s, 'no')}>
              {t('Ignorieren', 'Ignora', 'Ignore')}
            </button>
          </div>
        </div>
      </div>
    );
  return (
    <section className="review">
      <div className="review-heading">
        <div className="document-title">
          <button className="backlink icon-btn" aria-label={backLabel} title={backLabel} onClick={back}><ArrowLeft /></button>
          <FileIcon format={doc.format} scan={doc.pages.some((pg) => pg.scan)} />
          <div>
            <h1>{doc.name}</h1>
            <p className="doc-meta">
              {doc.sample && <span>{t('Beispiel', 'Esempio', 'Sample')}</span>}
              {doc.format === 'DOCX' ? 'Word' : 'PDF'} / {doc.language}
              {!p.single && p.unsaved && <span className="unsaved">{t('Nicht gesichert', 'Non salvato', 'Unsaved')}</span>}
            </p>
          </div>
        </div>
        <div className="button-row">
          <div className="history">
            <button
              className="icon-btn"
              disabled={!history.past.length}
              onClick={undo}
              aria-label={t('Rückgängig', 'Annulla', 'Undo')}
              title={t('Rückgängig', 'Annulla', 'Undo') + ' (' + keyLabel('Z', t) + ')'}
            >
              <Undo2 />
            </button>
            <button
              className="icon-btn"
              disabled={!history.future.length}
              onClick={redo}
              aria-label={t('Wiederholen', 'Ripeti', 'Redo')}
              title={t('Wiederholen', 'Ripeti', 'Redo') + ' (' + keyLabel('Z', t, true) + ')'}
            >
              <Redo2 />
            </button>
          </div>
          <button className="secondary ai-action" disabled={noAiText} title={noAiText
            ? t('Vollständig analysierter Text erforderlich. Scans werden noch nicht unterstützt.',
              'Serve testo analizzato per intero. Le scansioni non sono ancora supportate.',
              'Fully analysed text required. Scans are not supported yet.') : undefined}
            onClick={() => setRelease('ai')}>
            <Sparkles />
            {t('Für KI vorbereiten', 'Prepara per l’IA', 'Prepare for AI')}
          </button>
          <button className="primary" onClick={() => setRelease('file')}>
            <Share2 />
            {t('Datei weitergeben', 'Esporta file', 'Share file')}
          </button>
        </div>
      </div>
      {!enabled && <p className="notice">{reason}</p>}
      <div className={'review-grid ' + (panel ? '' : 'no-panel')}>
        <div className="viewer">
          <div className="viewer-tools">
            <div className={doc.pages.length === 1 ? 'pager only-page' : 'pager'}>
              <button
                className="icon-btn"
                aria-label={t('Vorherige Seite', 'Pagina precedente', 'Previous page')}
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft />
              </button>
              <span>
                {page + 1} / {doc.pages.length}
              </span>
              <button
                className="icon-btn"
                aria-label={t('Nächste Seite', 'Pagina successiva', 'Next page')}
                disabled={page + 1 >= doc.pages.length}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <div className="seg">
              <button
                className={tool === 'select' ? 'active' : ''}
                aria-pressed={tool === 'select'}
                onClick={() => setTool('select')}
                disabled={view !== 'edit'}
              >
                <MousePointer2 />
                {t('Auswählen', 'Seleziona', 'Select')}
              </button>
              <button
                className={tool === 'area' ? 'active' : ''}
                aria-pressed={tool === 'area'}
                onClick={() => { search.close(); setTool('area'); }}
                disabled={view !== 'edit'}
              >
                <Square />
                {t('Bereich zeichnen', 'Disegna area', 'Draw area')}
              </button>
            </div>
            <button className={'text-tool' + (search.active ? ' current' : '')} aria-pressed={search.active}
              title={keyLabel('F', t)} onClick={() => search.active ? search.close() : openSearch()}>
              <Search />{t('Text suchen', 'Cerca testo', 'Find text')}
            </button>
            <div className="zoom">
              <button
                className="icon-btn"
                aria-label={t('Verkleinern', 'Riduci', 'Zoom out')}
                disabled={zoom <= 0.6}
                onClick={() => setZoom((z) => Math.round((z - 0.1) * 10) / 10)}
              >
                <ZoomOut />
              </button>
              <span>{Math.round(zoom * 100)} %</span>
              <button
                className="icon-btn"
                aria-label={t('Vergrößern', 'Ingrandisci', 'Zoom in')}
                disabled={zoom >= 1.6}
                onClick={() => setZoom((z) => Math.round((z + 0.1) * 10) / 10)}
              >
                <ZoomIn />
              </button>
            </div>
            <div className="tools-end">
              <div className="seg">
                {doc.imported && doc.format === 'PDF' && (
                  <button className={view === 'original' ? 'active' : ''} onClick={() => { search.close(); setView('original'); }}>
                    {t('Original', 'Originale', 'Original')}
                  </button>
                )}
                <button className={view === 'edit' ? 'active' : ''} onClick={() => setView('edit')}>
                  <Highlighter />
                  {t('Bearbeiten', 'Modifica', 'Review')}
                </button>
                <button
                  className={view === 'result' ? 'active' : ''}
                  disabled={!doc.protectedExport || layout.failed}
                  onClick={() => { search.close(); setView('result'); }}
                >
                  <Eye />
                  {t('Ergebnis', 'Risultato', 'Result')}
                </button>
              </div>
              <button
                className="icon-btn"
                onClick={() => { search.close(); setPanel(!panel); }}
                aria-label={
                  panel
                    ? t('Fundstellen ausblenden', 'Nascondi occorrenze', 'Hide findings')
                    : t('Fundstellen einblenden', 'Mostra occorrenze', 'Show findings')
                }
              >
                {panel ? <PanelRightClose /> : <PanelRightOpen />}
              </button>
            </div>
          </div>
          {view === 'result' && <label className="preview-options">
            <Eye />{t('Namen in der Datei', 'Nomi nel file', 'Names in file')}
            <select value={doc.fileNames ?? 'redact'} onChange={(e) => setNames(e.target.value as FileNames)}>
              <option value="redact">{t('Schwärzen', 'Oscura', 'Redact')}</option>
              <option value="neutral">{t('Neutrale Platzhalter', 'Segnaposto neutri', 'Neutral placeholders')}</option>
              <option value="role">{t('Rollen-Platzhalter', 'Segnaposto per ruolo', 'Role placeholders')}</option>
            </select>
          </label>}
          {tool === 'area' && view === 'edit' && <div className="drawing-hint">
            <Square />{t('Rechteck aufziehen. Alle berührten Zeichen werden entfernt.',
              'Disegna un rettangolo. Tutti i caratteri toccati vengono rimossi.',
              'Draw a rectangle. All characters it touches will be removed.')}
            <button className="secondary" onClick={() => setTool('select')}>{t('Fertig', 'Fine', 'Done')} <kbd>Esc</kbd></button>
          </div>}
          <div className="paper-well" ref={well} onPointerDown={(e) => {
            if ((e.target as Element).closest('.hit-card, .sel-bar')) return;
            setPop(null);
            setSel(null);
            setAreaPop(null);
          }}>
            {pg && view === 'result' ? (
              <ResultPage doc={doc} page={page} hits={out} zoom={zoom} t={t} />
            ) : pg && (
              <div
                ref={sheetRef}
                className={(doc.format === 'DOCX' ? 'paper word-paper' : 'paper') + (tool === 'area' ? ' drawing' : '')}
                style={{
                  width: zoom * 100 + '%',
                  aspectRatio: doc.format === 'DOCX' ? undefined : W + ' / ' + H,
                }}
              >
                {doc.format === 'DOCX' ? (
                  <article className="word-result">
                    {pg.lines.map((line, i) => {
                          const base = position;
                          position += line.length + 1;
                          return (
                            <p key={i} data-start={base} onMouseUp={pick} onKeyUp={pick}>
                              {line ? markedParts(base, line) : ' '}
                            </p>
                          );
                        })}
                  </article>
                ) : (pg.scan || view === 'original') && doc.imported ? (
                  <img
                    className="source-image"
                    src={doc.previews?.[page]}
                    alt={t('Gerenderte Originalseite', 'Pagina originale', 'Rendered original page')}
                  />
                ) : (
                  <>
                    {!pg.geometry && (
                      <div className="letter-rule">
                        <i />
                        <i />
                      </div>
                    )}
                    {pg.geometry?.boxes?.map((r, i) => (
                      <span
                        key={'box' + i}
                        className="ink black-bar"
                        style={{
                          left: (r.x / W) * 100 + '%',
                          top: ((H - r.y - r.h) / H) * 100 + '%',
                          width: (r.w / W) * 100 + '%',
                          height: (r.h / H) * 100 + '%',
                        }}
                      />
                    ))}
                    {pg.lines.map((line, i) => {
                          const base = position;
                          position += line.length + 1;
                          const row = geometry(pg, i);
                          return (
                            <span
                              key={i}
                              data-start={base}
                              onMouseUp={pick}
                              onKeyUp={pick}
                              className="ink"
                              style={{
                                left: (100 * row.x) / W + '%',
                                top: (100 * (row.y - row.size * 0.8)) / H + '%',
                                fontSize: (100 * row.size) / W + 'cqw',
                                fontFamily: cssFont(row.font),
                                fontWeight: row.font === 'Courier-Bold' ? 700 : 400,
                              }}
                            >
                              {markedParts(base, line)}
                            </span>
                          );
                        })}
                  </>
                )}
                {view === 'edit' &&
                  pageAreas.map((a) => (
                    <button
                      key={a.id}
                      className={'area-box ' + (areaPop?.id === a.id ? 'marked' : '')}
                      aria-label={t('Gezeichneter Bereich', 'Area disegnata', 'Drawn area')}
                      style={{ left: a.x * 100 + '%', top: a.y * 100 + '%', width: a.w * 100 + '%', height: a.h * 100 + '%' }}
                      onClick={(e) => {
                        setPop(null);
                        setAreaPop({ id: a.id, ...placeAt(e.currentTarget) });
                      }}
                    />
                  ))}
                {view === 'edit' && tool === 'area' && (
                  <div
                    className="draw-layer"
                    onPointerCancel={() => setDraft(null)}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || !e.isPrimary) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const s = point(e);
                      setAreaPop(null);
                      setDraft({ x0: s.x, y0: s.y, x1: s.x, y1: s.y });
                    }}
                    onPointerMove={(e) => {
                      if (draft) setDraft({ ...draft, x1: point(e).x, y1: point(e).y });
                    }}
                    onPointerUp={(e) => {
                      if (!draft || !e.isPrimary) return;
                      const end = point(e),
                        rect = {
                          x: Math.min(draft.x0, end.x),
                          y: Math.min(draft.y0, end.y),
                          w: Math.abs(end.x - draft.x0),
                          h: Math.abs(end.y - draft.y0),
                        };
                      setDraft(null);
                      if (rect.w < 0.01 || rect.h < 0.005) return;
                      const a = addArea(rect);
                      const box = sheetRef.current!.getBoundingClientRect(),
                        w = well.current!.getBoundingClientRect();
                      setAreaPop({
                        id: a.id,
                        left: Math.max(8, box.left - w.left + (rect.x * box.width) + well.current!.scrollLeft),
                        top: box.top - w.top + (rect.y + rect.h) * box.height + well.current!.scrollTop + 8,
                      });
                    }}
                  >
                    {draft && (
                      <i
                        className="area-draft"
                        style={{
                          left: Math.min(draft.x0, draft.x1) * 100 + '%',
                          top: Math.min(draft.y0, draft.y1) * 100 + '%',
                          width: Math.abs(draft.x1 - draft.x0) * 100 + '%',
                          height: Math.abs(draft.y1 - draft.y0) * 100 + '%',
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
            {focus && pop && (
              <div className="hit-card" style={{ left: pop.left, top: pop.top }} role="dialog" aria-label={focus.text}>
                <div className="hit-card-head">
                  <div>
                    <strong>{focus.text}</strong>
                    <small>
                      {categoryName(focus.category, t)}
                      {SEP}
                      {ofEntity(focus.entity.id).length}× {t('im Dokument', 'nel documento', 'in document')}
                      {SEP}
                      {focus.sources.map((s) => sourceName(s, t)).join(', ')}
                    </small>
                  </div>
                  <button className="icon-btn" aria-label={t('Schließen', 'Chiudi', 'Close')} onClick={() => setPop(null)}>
                    <X />
                  </button>
                </div>
                {focus.sources.includes('area') ? (
                  <p className="lock-line">
                    <Lock />
                    {t(
                      'Teil eines gezeichneten Bereichs. Wird immer entfernt; zum Ändern den Bereich entfernen.',
                      'Parte di un’area disegnata. Viene sempre rimossa; per modificarla rimuovi l’area.',
                      'Part of a drawn area. Always removed; remove the area to change it.',
                    )}
                  </p>
                ) : (
                <div className="mode-seg">
                  {(['alias', 'redact', 'keep'] as Mode[]).map((m) => (
                    <button
                      key={m}
                      aria-pressed={focus.mode === m}
                      className={focus.mode === m ? 'selected' : ''}
                      onClick={() => decide(focus, m)}
                    >
                      {modeIcon(m)}
                      {modeName(m, t)}
                    </button>
                  ))}
                </div>
                )}
                {!focus.sources.includes('area') && <>
                <div className="apply-row">
                  {ofEntity(focus.entity.id).length > 1 && (
                    <button className="link-button" onClick={() => applyDoc(focus.entity.id, focus.mode)}>
                      {t(
                        'Für alle ' + ofEntity(focus.entity.id).length + ' im Dokument übernehmen',
                        'Applica a tutte le ' + ofEntity(focus.entity.id).length + ' nel documento',
                        'Apply to all ' + ofEntity(focus.entity.id).length + ' in document',
                      )}
                    </button>
                  )}
                  {!p.single && (
                    <button className="link-button" onClick={() => applyFolder(focus.entity.id, focus.mode)}>
                      {t('Als Mappenvorgabe übernehmen', 'Usa come regola del fascicolo', 'Set as folder default')}
                    </button>
                  )}
                </div>
                <div className="two-col">
                  <label>
                    {t('Kategorie', 'Categoria', 'Category')}
                    <select value={focus.category} onChange={(e) => recategorize(focus, e.target.value as Category)}>
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {categoryName(c, t)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(focus.category === 'person' || focus.category === 'org') && (
                    <label>
                      {t('Rolle', 'Ruolo', 'Role')}
                      <select
                        value={focus.entity.role ?? ''}
                        onChange={(e) =>
                          updateEntity(focus.entity.id, { role: (e.target.value || undefined) as Role | undefined })
                        }
                      >
                        <option value="">{t('Keine', 'Nessuno', 'None')}</option>
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {roleName(r, t('DE', 'IT', 'EN'))}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                </>}
                {eff.get(focus.key)?.overlapped && (
                  <p className="lock-line">
                    {t(
                      'Überlagert: Eine überlappende Markierung einer anderen Partei schwärzt diese Stelle.',
                      'Sovrapposto: un’evidenziazione sovrapposta di un’altra parte oscura questo punto.',
                      'Overlapped: an overlapping marking of another party redacts this occurrence.',
                    )}
                  </p>
                )}
                {focus.mode === 'alias' && !eff.get(focus.key)?.overlapped && (
                  <p className="placeholder-line">
                    {t('Platzhalter', 'Segnaposto', 'Placeholder')} <code>[{focus.entity.alias}]</code>
                  </p>
                )}
                {focus.explicit && (
                  <p className="lock-line">
                    <Lock />
                    {t(
                      'Einzeln entschieden. Sammelaktionen je Kategorie lassen diese Stelle unverändert.',
                      'Scelta individuale. Le azioni per categoria non la modificano.',
                      'Decided individually. Category bulk actions leave it unchanged.',
                    )}
                  </p>
                )}
              </div>
            )}
            {sel && (
              <div className="sel-bar" style={{ left: sel.left, top: sel.top }}>
                {(() => {
                  const text = body.slice(sel.start, sel.end),
                    matches = searchText(searchable(p, office, doc, hits, false).pages, text, false).filter((m) => m.status === 'open'),
                    rest = matches.filter((m) => !(m.page === page && m.start === sel.start && m.end === sel.end));
                  const done = () => {
                    setSel(null);
                    setPartyMenu(false);
                    setAssigned(null);
                    window.getSelection()?.removeAllRanges();
                  };
                  if (assigned)
                    return (
                      <>
                        <span className="sel-note">
                          {t('Zugeordnet', 'Assegnato', 'Assigned')}: {assigned.names[0]}
                        </span>
                        {rest.length > 0 && (
                          <button
                            className="secondary"
                            onClick={() => {
                              assign(rest, assigned);
                              done();
                            }}
                          >
                            {t('Überall zuordnen', 'Assegna ovunque', 'Assign everywhere')} ({rest.length})
                          </button>
                        )}
                      </>
                    );
                  return (
                    <>
                      <button
                        className="primary"
                        onClick={() => {
                          markText(sel.start, sel.end);
                          done();
                        }}
                      >
                        <Highlighter />
                        {t('Schwärzen', 'Oscura', 'Redact')}
                      </button>
                      <button className="secondary" onClick={() => {
                        markText(sel.start, sel.end, 'alias');
                        done();
                      }}>
                        <Tag />{modeName('alias', t)}
                      </button>
                      {rest.length > 0 && rest.length < matches.length &&
                        Object.keys(doc.manual).length + matches.length <= 2000 &&
                        Object.keys(doc.choices).length + matches.length <= 10000 && (
                        <button className="secondary" onClick={() => {
                          commit((pr) => markMatches(pr, matches, 'redact'));
                          setNote(matches.length);
                          done();
                        }}>
                          {t('Alle im Dokument schwärzen', 'Oscura nel documento', 'Redact all in document')} ({matches.length})
                        </button>
                      )}
                      <button className="secondary" onClick={() => { done(); openSearch(text); }}>
                        <Search />{t('Suchen', 'Cerca', 'Find')}
                      </button>
                      <div className="party-pick">
                        <button
                          className="secondary"
                          aria-expanded={partyMenu}
                          onClick={() => setPartyMenu(!partyMenu)}
                        >
                          <Users />
                          {t('Zu Partei zuordnen', 'Assegna a una parte', 'Assign to party')}
                        </button>
                        {partyMenu && (
                          <div className="party-menu" role="menu">
                            {p.entities
                              .filter((e) => e.category === 'person' || e.category === 'org')
                              .filter((e) => hits.some((h) => h.entity.id === e.id) || p.docs.length > 1)
                              .map((e) => (
                                <button
                                  key={e.id}
                                  role="menuitem"
                                  onClick={() => {
                                    assign([{ page, start: sel.start, end: sel.end }], e);
                                    setPartyMenu(false);
                                    if (rest.length) setAssigned(e);
                                    else done();
                                  }}
                                >
                                  <i className={'entity-dot ' + e.category} />
                                  <span>{e.names[0]}</span>
                                  <code>[{placeholder(e, p, doc.language)}]</code>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
                <button
                  className="icon-btn"
                  aria-label={t('Schließen', 'Chiudi', 'Close')}
                  onClick={() => {
                    setSel(null);
                    setPartyMenu(false);
                    setAssigned(null);
                  }}
                >
                  <X />
                </button>
              </div>
            )}
            {focusArea && areaPop && (
              <div className="sel-bar" style={{ left: areaPop.left, top: areaPop.top }}>
                <span className="sel-note">
                  {t('Bereich geschwärzt', 'Area oscurata', 'Area redacted')}
                  {focusArea.keys.length
                    ? SEP +
                      focusArea.keys.length +
                      ' ' +
                      (focusArea.keys.length === 1
                        ? t('Textstelle', 'passaggio', 'text passage')
                        : t('Textstellen', 'passaggi', 'text passages'))
                    : ''}
                </span>
                <button className="secondary" onClick={() => removeArea(focusArea.id)}>
                  <Trash2 />
                  {t('Entfernen', 'Rimuovi', 'Remove')}
                </button>
                <button className="icon-btn" aria-label={t('Schließen', 'Chiudi', 'Close')} onClick={() => setAreaPop(null)}>
                  <X />
                </button>
              </div>
            )}
          </div>
          <div className="page-foot">
            <span>
              {view !== 'edit' ? (view === 'result'
                ? t('Vorschau der Datei für Dritte', 'Anteprima del file da condividere', 'Preview of the file to share')
                : t('Unverändertes Original', 'Originale invariato', 'Unchanged original')) : tool === 'area'
                ? t(
                    'Rechteck über Text, Unterschrift, Stempel oder Logo ziehen.',
                    'Trascina un rettangolo su testo, firma, timbro o logo.',
                    'Drag a rectangle over text, a signature, stamp or logo.',
                  )
                : (
                  <span className="legend">
                    <mark className="mode-alias">{modeName('alias', t)}</mark>
                    <mark className="mode-redact">{modeName('redact', t)}</mark>
                    <mark className="mode-keep">{modeName('keep', t)}</mark>
                  </span>
                )}
            </span>
            {view === 'edit' && tool === 'select' && <span>
              {t('Text direkt mit der Maus markieren', 'Seleziona il testo con il mouse', 'Drag to select text')}
            </span>}
          </div>
        </div>
        {panel && (
          <aside className="inspector">
            {search.active ? <TextSearch search={search} p={p} doc={doc} t={t} apply={(items, mode) => {
              commit((pr) => markMatches(pr, items, mode));
              setNote(items.length);
              search.close();
              setModeFilter('all');
            }} /> : <>
            <div className="section-title">
              <h2>{view === 'result' ? t('Dateivorschau', 'Anteprima file', 'File preview') : t('Fundstellen', 'Occorrenze', 'Findings')} <span className="count">{hits.length}</span></h2>
              <button className="icon-btn" title={keyLabel('F', t)} onClick={() => openSearch()}
                aria-label={t('Begriff im Dokument suchen', 'Cerca nel documento', 'Search the document')}><Search /></button>
            </div>
            <div className="mode-filters">
              {(['redact', 'alias', 'keep'] as const).map((m) =>
                <button key={m} className={m} disabled={view === 'result'} aria-pressed={view === 'edit' && modeFilter === m}
                  onClick={() => setModeFilter(modeFilter === m ? 'all' : m)}>
                  <span>{modeIcon(m)}<b>{sums[m]}</b></span>
                  {m === 'redact' ? t('Geschwärzt', 'Oscurati', 'Redacted') : m === 'alias'
                    ? t('Pseudonyme', 'Pseudonimi', 'Pseudonyms') : modeName('keep', t)}
                </button>)}
            </div>
            {view === 'result' ? (
              <div className="preview-detail">
                <p>{t('Die Vorschau zeigt die neue Datei. Für den KI-Text gelten eigene Platzhalter.',
                  'L’anteprima mostra il nuovo file. Il testo per l’IA usa segnaposto propri.',
                  'This preview shows the new file. AI text uses separate placeholders.')}</p>
                <Residuals leaks={leaks} kept={kept} t={t} show={showSpots} />
                <button className="secondary" onClick={() => setView('edit')}>
                  <Highlighter />{t('Auswahl bearbeiten', 'Modifica selezione', 'Edit selection')}
                </button>
              </div>
            ) : <>
            {leaks.length > 0 && <div className="leak-list">
              {leaks.map((r) => <button key={r.name} onClick={() => openSearch(r.name)}>
                <Search /><span><b>{r.name}</b> {r.count}× {t('noch lesbar', 'in chiaro', 'still readable')}</span>
                <ChevronRight />
              </button>)}
            </div>}
            {doc.only && (
              <p className="muted small only-note">
                {t('Beim Hinzufügen gewählt: nur ', 'Scelto all’aggiunta: solo ', 'Chosen when added: only ')}
                {doc.only.map((c) => categoryShort(c, t)).join(', ')}
                {t(
                  ' schwärzen, Übriges bleibt sichtbar.',
                  ' oscurati, il resto resta visibile.',
                  ' redacted, everything else stays visible.',
                )}
              </p>
            )}
            <button className="secondary cat-open" onClick={() => setCatsOpen(true)}>
              <Highlighter />
              {t('Nach Kategorie schwärzen …', 'Oscura per categoria …', 'Redact by category …')}
            </button>
            {!!tips.length && (
              <div className="tips-toggle">
                <button aria-expanded={tipsOpen} onClick={() => setTipsOpen(!tipsOpen)}>
                  <Link2 />
                  {plural(
                    tips.length,
                    t,
                    ['Vorschlag prüfen', 'Vorschläge prüfen'],
                    ['suggerimento da verificare', 'suggerimenti da verificare'],
                    ['suggestion to review', 'suggestions to review'],
                  )}
                  <ChevronDown className="chev" />
                </button>
                {tipsOpen && <div className="tips">{tips.map(tipView)}</div>}
              </div>
            )}
            <select
              className="cat-filter"
              aria-label={t('Kategorie', 'Categoria', 'Category')}
              value={filter}
              onChange={(e) => setFilter(e.target.value as Category | 'all')}
            >
              <option value="all">
                {t('Alle Kategorien', 'Tutte le categorie', 'All categories')} ({hits.length})
              </option>
              {present.map((c) => (
                <option key={c} value={c}>
                  {categoryShort(c, t)} ({hits.filter((h) => h.category === c).length})
                </option>
              ))}
            </select>
            {filter !== 'all' && (
              <div className="bulk">
                <span>{allInDocument(filter, t)}</span>
                <div className="mode-mini">
                  {(['alias', 'redact', 'keep'] as Mode[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => bulk(filter, m)}
                      title={modeName(m, t)}
                      aria-label={allInDocument(filter, t) + ': ' + modeName(m, t)}
                    >
                      {modeIcon(m)}
                    </button>
                  ))}
                </div>
                {protectedCount(filter) + neverCount(filter) > 0 && (
                  <small className="lock-line">
                    <Lock />
                    {[
                      protectedCount(filter)
                        ? plural(
                            protectedCount(filter),
                            t,
                            ['einzeln entschiedene Stelle', 'einzeln entschiedene Stellen'],
                            ['scelta individuale', 'scelte individuali'],
                            ['individually decided occurrence', 'individually decided occurrences'],
                          )
                        : '',
                      neverCount(filter)
                        ? plural(
                            neverCount(filter),
                            t,
                            ['Eintrag ‚Nie verändern‘', 'Einträge ‚Nie verändern‘'],
                            ['voce «Mai modificare»', 'voci «Mai modificare»'],
                            ['“Never change” entry', '“Never change” entries'],
                          )
                        : '',
                    ]
                      .filter(Boolean)
                      .join(SEP)}{' '}
                    {protectedCount(filter) + neverCount(filter) === 1
                      ? t('bleibt unverändert', 'resta invariata', 'stays unchanged')
                      : t('bleiben unverändert', 'restano invariate', 'stay unchanged')}
                  </small>
                )}
              </div>
            )}
            <div className="groups">
              {shown.map((g) => {
                const mode = groupMode(g),
                  open = expanded === g.id,
                  first = g.hits[0]!,
                  Icon = g.area ? Square : categoryIcon[first.category];
                return (
                  <div className={'group ' + (open ? 'open' : '')} key={g.id}>
                    <div className="group-head">
                      <button
                        className="group-title"
                        aria-expanded={open}
                        onClick={() => {
                          setExpanded(open ? '' : g.id);
                          if (open) return;
                          setPage(first.page);
                          setView('edit');
                          setTool('select');
                          requestAnimationFrame(() => sheetRef.current?.querySelector<HTMLElement>('[data-keys~="' + CSS.escape(first.key) + '"]')?.scrollIntoView({ block: 'center' }));
                        }}
                      >
                        <i className={'category-icon ' + (g.area ? 'area' : first.category)}><Icon /></i>
                        <span>
                          <b>
                            {g.area ? t('Gezeichnete Bereiche', 'Aree disegnate', 'Drawn areas') : spelling(g.hits)}
                          </b>
                          <small>
                            {g.area ? modeName('redact', t) : categoryName(first.category, t)}
                            {SEP}
                            {g.hits.length}×
                            {mode === 'alias' && !g.area ? SEP + '[' + g.entity.alias + ']' : ''}
                            {g.hits.some((h) => h.explicit) ? ' ' : ''}
                          </small>
                        </span>
                        {g.hits.some((h) => h.explicit) && <Lock className="lock" />}
                        <ChevronDown className="chev" />
                      </button>
                      {!g.area && (
                        <div className="mode-mini">
                          {(['alias', 'redact', 'keep'] as Mode[]).map((m) => (
                            <button
                              key={m}
                              aria-pressed={mode === m}
                              className={mode === m ? 'selected ' + m : ''}
                              onClick={() => setGroup(g, m)}
                              title={modeName(m, t)}
                              aria-label={g.entity.names[0] + ': ' + modeName(m, t)}
                            >
                              {modeIcon(m)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {open && (
                      <div className="group-body">
                        {!g.area && g.entity.names.length > 1 && (
                          <div className="variants">
                            <small>{t('Varianten', 'Varianti', 'Variants')}</small>
                            {g.entity.names.map((n, i) => (
                              <span className="chip" key={n}>
                                {n}
                                {i > 0 && (
                                  <button
                                    aria-label={t('Variante abtrennen', 'Separa variante', 'Split variant') + ' ' + n}
                                    title={t('Als eigene Partei führen', 'Gestisci come parte separata', 'Treat as separate party')}
                                    onClick={() => splitVariant(g.entity, n)}
                                  >
                                    <X />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        {!g.area && (first.category === 'person' || first.category === 'org') && (
                          <label className="inline-label">
                            {t('Rolle', 'Ruolo', 'Role')}
                            <select
                              value={g.entity.role ?? ''}
                              onChange={(e) =>
                                updateEntity(g.entity.id, { role: (e.target.value || undefined) as Role | undefined })
                              }
                            >
                              <option value="">{t('Keine', 'Nessuno', 'None')}</option>
                              {roles.map((r) => (
                                <option key={r} value={r}>
                                  {roleName(r, t('DE', 'IT', 'EN'))}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <ul className="occurrences">
                          {g.hits.map((h) => (
                            <li key={h.key}>
                              <button
                                className="occ"
                                onClick={() => {
                                  setPage(h.page);
                                  setView('edit');
                                  setTool('select');
                                  requestAnimationFrame(() => {
                                    const el = sheetRef.current?.querySelector<HTMLElement>('[data-keys~="' + CSS.escape(h.key) + '"]');
                                    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                                    if (el) setPop({ key: h.key, ...placeAt(el) });
                                  });
                                }}
                              >
                                <span>
                                  {doc.pages.length > 1 ? t('S.', 'p.', 'p.') + ' ' + (h.page + 1) + ' ' : ''}
                                  <b>{h.text}</b>
                                </span>
                                <small>
                                  {modeName(eff.get(h.key)?.mode ?? h.mode, t)}
                                  {eff.get(h.key)?.overlapped ? ' (' + t('überlagert', 'sovrapposto', 'overlapped') + ')' : ''}
                                  {h.explicit && <Lock />}
                                </small>
                              </button>
                            </li>
                          ))}
                        </ul>
                        {g.area && (
                          <div className="tip-actions">
                            {pageAreas.map((a, i) => (
                              <button key={a.id} className="secondary" onClick={() => removeArea(a.id)}>
                                <Trash2 />
                                {t('Bereich', 'Area', 'Area')} {i + 1}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {!shown.length && (
                <p className="muted small empty-list">{t('Keine Fundstellen.', 'Nessuna occorrenza.', 'No findings.')}</p>
              )}
            </div>
            </>}
            </>}
          </aside>
        )}
      </div>
      {note > 0 && (
        <div className="toast review-toast" role="status">
          {plural(note, t, ['Stelle geändert', 'Stellen geändert'], ['occorrenza modificata', 'occorrenze modificate'], ['occurrence changed', 'occurrences changed'])}
          {SEP}
          <button
            className="link-button"
            onClick={() => {
              undo();
              setNote(0);
            }}
          >
            {t('Rückgängig', 'Annulla', 'Undo')}
          </button>
        </div>
      )}
      {release === 'file' && (
        <FileRelease
          doc={doc}
          hits={hits}
          p={p}
          t={t}
          enabled={enabled}
          reason={reason}
          exportFile={() => save(doc, hits)}
          setNames={setNames}
          show={showSpots}
          close={() => setRelease(null)}
        />
      )}
      {catsOpen && (
        <CategoryRedact
          p={p}
          doc={doc}
          office={office}
          t={t}
          close={() => setCatsOpen(false)}
          apply={(cats, docId) => {
            const { changed } = redactCategories(p, cats, office, docId);
            commit((pr) => redactCategories(pr, cats, office, docId).project);
            notify(changed);
          }}
        />
      )}
      {release === 'ai' && !noAiText && <AiRelease
          doc={doc}
          hits={hits}
          p={p}
          office={office}
          t={t}
          setDates={(v) => commit((pr) => ({ ...pr, aiDates: v }))}
          incomplete={modelsMissing}
          show={showSpots}
          close={() => setRelease(null)}
          others={others}
        />}
    </section>
  );
}

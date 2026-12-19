import { desktop, macDesktop, SaveError } from './desktop';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronRight,
  FileArchive,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  Gauge,
  Globe2,
  HelpCircle,
  LayoutGrid,
  Menu,
  Search,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { Dashboard, ProjectView } from './Projects';
import { Review } from './Review';
import { BatchDialog, RestorePanel } from './Release';
import { Library, Recognition, readCsv, toCsv } from './Library';
import { Dialog, keyLabel } from './ui';
import {
  aliasProblem,
  editParty,
  emptyProject,
  hitsFor,
  indexProject,
  initialWorkspace,
  labelsElsewhere,
  placeholder,
  relinked,
  withTaken,
} from './recognition';
import { ImportProblem, download, expandFiles, exportDocument, importDocument } from './files';
import { emit, fileHits, outputSig } from './output';
import { acceptPrivate, analyze, canPrepare, liveReady, prepareModels, preparingModels } from './live';
import { comparable, projectRecord, readTerms, restore, seal, unseal } from './vault';
import {
  SEP,
  categories,
  categoryShort,
  modeName,
  normalize,
  plural,
  quote,
  uuid,
  type Category,
  type Doc,
  type Entity,
  type Hit,
  type Locale,
  type Mode,
  type Pack,
  type Project,
  type Settings,
  type Term,
  type Translate,
} from './types';
import logo from '../../../src/brand/pseudodoc-logo.svg';
import { downloadName } from '../../../src/export/download-name';
type View = 'home' | 'project' | 'document' | 'library' | 'recognition';
type Popup = {
  kind: 'new' | 'open' | 'save' | 'openLib' | 'saveLib' | 'search' | 'alias' | 'help' | 'relink' | 'import' | 'restore';
  file?: File;
  entity?: Entity;
  doc?: Doc;
  scope?: string;
  target?: string;
  /** Kategorie-Auswahl im Importdialog gleich aufgeklappt zeigen. */
  categories?: boolean;
};
const setLocaleText =
  (locale: Locale): Translate =>
  (de, it, en) =>
    locale === 'de' ? de : locale === 'it' ? it : en;
/** Paket 6: Importfehler mit Datei und Ursache. */
function importMessage(error: unknown, t: Translate) {
  if (!(error instanceof ImportProblem))
    return t(
      'Import abgebrochen. Bitte Format und Größe prüfen (PDF oder Word, je Datei bis 10 MB).',
      'Importazione interrotta. Verifica formato e dimensione (PDF o Word, 10 MB per file).',
      'Import stopped. Check format and size (PDF or Word, 10 MB per file).',
    );
  const n = error.file;
  return {
    forms: t(
      n + ' enthält Kommentare oder Formularfelder und kann nicht geöffnet werden.',
      n + ' contiene commenti o campi modulo e non può essere aperto.',
      n + ' contains comments or form fields and cannot be opened.',
    ),
    revisions: t(
      n + ' enthält Änderungsverfolgung. Änderungen in Word annehmen oder ablehnen und erneut öffnen.',
      n + ' contiene revisioni. Accetta o rifiuta le modifiche in Word e riaprilo.',
      n + ' contains tracked changes. Accept or reject them in Word and open it again.',
    ),
    size: t(n + ' ist größer als 10 MB.', n + ' supera 10 MB.', n + ' is larger than 10 MB.'),
    total: t(
      'Die Dateien sind zusammen größer als 40 MB.',
      'I file superano insieme 40 MB.',
      'The files are larger than 40 MB in total.',
    ),
    pages: t(n + ' hat mehr als 30 Seiten.', n + ' ha più di 30 pagine.', n + ' has more than 30 pages.'),
    password: t(n + ' ist passwortgeschützt.', n + ' è protetto da password.', n + ' is password-protected.'),
    count: t('Höchstens 20 Dateien je Import.', 'Al massimo 20 file per importazione.', 'At most 20 files per import.'),
    active: t(
      n + ' enthält Makros, Skripte, Anhänge oder aktive Inhalte und kann nicht geöffnet werden.',
      n + ' contiene macro, script, allegati o contenuti attivi e non può essere aperto.',
      n + ' contains macros, scripts, attachments or active content and cannot be opened.',
    ),
    format: t(
      n + ' ist keine lesbare PDF- oder Word-Datei.',
      n + ' non è un file PDF o Word leggibile.',
      n + ' is not a readable PDF or Word file.',
    ),
    resources: t(
      n + ' überschreitet die Verarbeitungsgrenzen (Textmenge oder Seitengröße).',
      n + ' supera i limiti di elaborazione (quantità di testo o formato pagina).',
      n + ' exceeds the processing limits (amount of text or page size).',
    ),
  }[error.reason];
}
/** Abgelegte Dateien einschließlich ganzer Ordner einsammeln. */
async function dropped(entries: FileSystemEntry[], fallback: File[]) {
  if (!entries.length) return fallback;
  const out: File[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) out.push(await new Promise<File>((ok, fail) => (e as FileSystemFileEntry).file(ok, fail)));
    else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader();
      let batch: FileSystemEntry[];
      do {
        batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
        for (const c of batch) await walk(c);
      } while (batch.length && out.length <= 200);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}
export function App() {
  const exampleOnly = location.protocol === 'file:';
  const [workspace, setWorkspace] = useState(initialWorkspace),
    [view, setView] = useState<View>('home'),
    [pid, setPid] = useState(desktop ? '' : 'laerche'),
    [did, setDid] = useState(desktop ? '' : 'mandat'),
    [libScope, setLibScope] = useState('office');
  const [locale, setLocale] = useState<Locale>('de'),
    t = setLocaleText(locale),
    startError = t(
      'Die Erkennung konnte nicht gestartet werden. Bitte PseudoDoc neu starten.',
      'Impossibile avviare il riconoscimento. Riavvia PseudoDoc.',
      'Recognition could not start. Please restart PseudoDoc.',
    );
  const [pop, setPop] = useState<Popup | null>(null),
    [problem, setProblem] = useState(''),
    // Vor der Erkennung gewählt: nur diese Kategorien schwärzen (leer = wie gewohnt).
    [only, setOnly] = useState<Category[]>([]),
    // G-2: Startfehler als Zustand, damit die Meldung der aktuellen Sprache folgt.
    [startFailed, setStartFailed] = useState(false),
    [busy, setBusy] = useState(''),
    [toast, say] = useState(''),
    [q, query] = useState(''),
    [sidebar, showSidebar] = useState(false),
    [preparing, setPreparing] = useState(false),
    [batch, setBatch] = useState<{ ids: string[]; results: Record<string, string> | null } | null>(null),
    [officeDirty, setOfficeDirty] = useState(false),
    [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null),
    [passProblem, setPassProblem] = useState(''),
    [projectTab, setProjectTab] = useState<'docs' | 'parties'>('docs');
  const [recent, setRecent] = useState(desktop ? [] : [
    { pid: 'laerche', did: 'antrag' },
    { pid: 'laerche', did: 'mandat' },
    { pid: 'laerche', did: 'nachtrag' },
    { pid: 'single-notiz', did: 'notiz' },
  ]);
  const fileInput = useRef<HTMLInputElement>(null),
    handler = useRef<(f: File[]) => void>(() => {}),
    lock = useRef(false);
  const reopenedFrom = useRef(new Map<string, string>());
  // Vor dem ersten Import gibt es keine aktive Mappe. Der Platzhalter bleibt außerhalb des Arbeitsbereichs.
  const [unselected] = useState(() => emptyProject('', '', 'south'));
  const p = workspace.projects.find((v) => v.id === pid) ?? workspace.projects[0] ?? unselected,
    doc = p.docs.find((d) => d.id === did);
  const title = (v: View) =>
    ({
      home: t('Start', 'Inizio', 'Home'),
      project: p.name,
      document: doc?.name ?? '',
      library: t('Bibliotheken', 'Biblioteche', 'Libraries'),
      recognition: t('Erkennung', 'Riconoscimento', 'Recognition'),
    })[v];
  const modal = (v: Popup | null) => {
    setProblem('');
    setPop(v);
    if (v?.kind === 'search') query('');
    if (v?.kind === 'import') setOnly([]);
  };
  const nav = (v: View) => {
    if (v !== 'project') setProjectTab('docs');
    setView(v);
    showSidebar(false);
    modal(null);
  };
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  useEffect(() => {
    if (!toast) {
      setToastAction(null);
      return;
    }
    const timer = setTimeout(() => say(''), toastAction ? 8000 : 4500);
    return () => clearTimeout(timer);
  }, [toast, toastAction]);
  // Paket 7: Rückfrage des Browsers bei ungesicherten Änderungen; im Browser wird nichts gespeichert.
  const dirty = officeDirty || workspace.projects.some((x) => x.unsaved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !lock.current) {
        e.preventDefault();
        modal({ kind: 'search' });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!macDesktop) return;
    const command = (event: Event) => {
      if (lock.current || document.querySelector('dialog[open]')) return;
      if (event.type === 'pseudodoc:new') modal({ kind: 'new' });
      if (event.type === 'pseudodoc:open') modal({ kind: 'import', target: 'single' });
    };
    window.addEventListener('pseudodoc:new', command);
    window.addEventListener('pseudodoc:open', command);
    return () => {
      window.removeEventListener('pseudodoc:new', command);
      window.removeEventListener('pseudodoc:open', command);
    };
  }, []);
  // Die Erkennung wird beim Start vorbereitet, wie in der installierten App; bis dahin werden keine Dateien angenommen.
  useEffect(() => {
    if (!canPrepare() || liveReady()) return;
    setPreparing(true);
    prepareModels()
      .catch(() => setStartFailed(true))
      .finally(() => setPreparing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (desktop || pop?.kind !== 'import' || !canPrepare() || liveReady()) return;
    setPreparing(true);
    prepareModels()
      .catch(() => setStartFailed(true))
      .finally(() => setPreparing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pop?.kind]);
  /** Paket 7: „Exportiert“ fällt nur bei Dokumenten zurück, deren Dateiausgabe sich geändert hat. */
  const settle = (project: Project, office: Term[], taken?: Set<string>): Project => {
    const indexed = indexProject(project, office, taken);
    return {
      ...indexed,
      docs: indexed.docs.map((d) => {
        if (!d.lastExport) return d;
        try {
          if (d.exportSig && outputSig(d, fileHits(d, hitsFor(d, indexed, office), indexed)) === d.exportSig) return d;
        } catch {
          // Nicht auswertbar: Exportstand gilt nicht mehr.
        }
        return { ...d, lastExport: undefined, exportSig: undefined };
      }),
    };
  };
  const change = (fn: (v: Project) => Project, id = p.id, invalidate = true) =>
    setWorkspace((w) => ({
      ...w,
      projects: w.projects.map((project) => {
        if (project.id !== id) return project;
        const next = fn(project),
          taken = labelsElsewhere(w.projects, id);
        return invalidate ? { ...settle(next, w.office, taken), unsaved: true } : indexProject(next, w.office, taken);
      }),
    }));
  const pin = (v: Project) => change((a) => ({ ...a, pinned: !a.pinned }), v.id, false);
  function open(project: Project, d?: Doc) {
    setPid(project.id);
    setProjectTab('docs');
    change((a) => ({ ...a, lastOpened: Date.now() }), project.id, false);
    const target = d ?? (project.single ? project.docs[0] : undefined);
    if (target && !target.attached) {
      nav('project');
      modal({ kind: 'relink', doc: target });
      return;
    }
    if (target) {
      setDid(target.id);
      setRecent((r) =>
        [
          { pid: project.id, did: target.id },
          ...r.filter((item) => item.pid !== project.id || item.did !== target.id),
        ].slice(0, 6),
      );
      nav('document');
    } else nav('project');
  }
  /** M1: Solange die Erkennung vorbereitet wird, nimmt die App keine Dateien an. */
  const waitForModels = () => {
    if (desktop && !liveReady() && !preparingModels()) {
      say(startError);
      return true;
    }
    if (!preparingModels()) return false;
    say(t('Die Erkennung wird noch vorbereitet. Bitte kurz warten.', 'Preparazione del riconoscimento in corso. Attendi.', 'Recognition is still being prepared. Please wait.'));
    return true;
  };
  const pick = (accept: string, callback: (f: File[]) => void, multi = false, directory = false) => {
    if (lock.current || waitForModels()) return;
    const input = fileInput.current!;
    input.value = '';
    input.accept = accept;
    input.multiple = multi;
    input.toggleAttribute('webkitdirectory', directory);
    handler.current = callback;
    input.click();
  };
  async function run(label: string, job: () => Promise<void>, failure?: string | ((e: unknown) => string)) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setProblem('');
    try {
      await job();
    } catch (error) {
      const message = error instanceof SaveError
        ? error.message === 'cancelled'
          ? t('Speichern abgebrochen.', 'Salvataggio annullato.', 'Save cancelled.')
          : t('Speichern fehlgeschlagen. Neuen Dateinamen wählen.', 'Salvataggio non riuscito. Scegli un nuovo nome.', 'Save failed. Choose a new filename.')
        : (typeof failure === 'function' ? failure(error) : failure) ??
        t(
          'Dieser Vorgang konnte nicht sicher abgeschlossen werden.',
          'Impossibile completare l’operazione in sicurezza.',
          'The operation could not be completed safely.',
        );
      setProblem(message);
      say(message);
    } finally {
      lock.current = false;
      setBusy('');
    }
  }
  /** Dateien annehmen: in eine Mappe oder als Einzeldokumente (target = 'single'). */
  function receive(files: File[], target: string, relink?: Doc) {
    if (!files.length || lock.current || waitForModels() || !liveReady()) return;
    acceptPrivate();
    const into = workspace.projects.find((x) => x.id === target);
    // Nur beim Hinzufügen über den Dialog und nie beim Zuordnen eines Originals.
    const limit = !relink && pop?.kind === 'import' && only.length ? [...only] : undefined;
    void run(
      t('Dokumente werden lokal gelesen und analysiert …', 'Lettura e analisi locale …', 'Reading and analysing locally …'),
      async () => {
        const list = await expandFiles(files);
        if (!list.length) throw Error('empty');
        if (list.reduce((n, f) => n + f.size, 0) > 40_000_000) throw new ImportProblem('', 'total');
        const models = into?.models ?? (workspace.settings.thorough ? ['gliner', 'bards'] : ['gliner']);
        const incoming: Doc[] = [];
        for (const f of list) {
          const item = await importDocument(f);
          if (relink && relink.hash !== item.hash) throw Error('fingerprint');
          item.modelResults = await analyze(item, models as Project['models']);
          if (limit) item.only = limit;
          incoming.push(item);
        }
        modal(null);
        setOnly([]);
        if (target === 'single') {
          const created = incoming.map((d) => ({
            ...emptyProject(d.name, '', 'south', workspace.settings),
            single: true,
            docs: [d],
          }));
          setWorkspace((w) => {
            const projects = [...w.projects];
            for (const x of created) projects.push(indexProject(x, w.office, labelsElsewhere(projects, x.id)));
            return { ...w, projects };
          });
          setPid(created[0]!.id);
          setDid(incoming[0]!.id);
          setRecent((r) => [{ pid: created[0]!.id, did: incoming[0]!.id }, ...r].slice(0, 6));
          nav('document');
          return;
        }
        change(
          (project) => ({
            ...project,
            docs: relink
              ? project.docs.map((d) =>
                  d.id === relink.id
                    ? relinked(d, incoming[0]!)
                    : d,
                )
              : [...project.docs, ...incoming],
          }),
          target,
        );
        if (relink) {
          setDid(relink.id);
          nav('document');
        } else setView('project');
        say(
          incoming.length +
            ' ' +
            (incoming.length === 1 ? t('Dokument hinzugefügt.', 'documento aggiunto.', 'document added.') : t('Dokumente hinzugefügt.', 'documenti aggiunti.', 'documents added.')),
        );
      },
      (error) =>
        relink && !(error instanceof ImportProblem)
          ? t(
              'Die Originaldatei passt nicht zur gespeicherten Fassung.',
              'Il file non corrisponde alla versione salvata.',
              'The file does not match the saved version.',
            )
          : importMessage(error, t),
    );
  }
  /** Paket 5: Einstellungen gelten nur für danach angelegte Mappen und Einzeldokumente. */
  const setSettings = (s: Settings) => setWorkspace((w) => ({ ...w, settings: s }));
  function setTerms(scope: string, list: Term[]) {
    if (scope === 'office') {
      setWorkspace((w) => ({
        ...w,
        office: list,
        projects: withTaken(w.projects, (pr, taken) => settle(pr, list, taken)),
      }));
      setOfficeDirty(true);
    } else change((pr) => ({ ...pr, terms: list }), scope);
  }
  const scopeTerms = (scope: string) =>
    scope === 'office' ? workspace.office : (workspace.projects.find((x) => x.id === scope)?.terms ?? []);
  function mergeTerms(scope: string, incoming: Term[]) {
    const merged = [...scopeTerms(scope)];
    for (const term of incoming)
      if (!merged.some((x) => x.category === term.category && normalize(x.name) === normalize(term.name))) merged.push(term);
    if (merged.length > 1000) throw Error('library-budget');
    setTerms(scope, merged);
    return merged.length;
  }
  function importLib(scope: string) {
    pick('.csv,.pdlibrary', ([file]) => {
      if (!file) return;
      acceptPrivate();
      if (/\.pdlibrary$/i.test(file.name)) {
        modal({ kind: 'openLib', file, scope });
        return;
      }
      void run(t('Bibliothek wird gelesen …', 'Lettura biblioteca …', 'Reading library …'), async () => {
        if (file.size > 300_000) throw Error('csv');
        mergeTerms(scope, readCsv(await file.text()));
        say(t('Bibliothek importiert.', 'Biblioteca importata.', 'Library imported.'));
      }, t('CSV prüfen: Name;Kategorie;Behandlung je Zeile.', 'Verifica il CSV: nome;categoria;trattamento.', 'Check the CSV: name;category;treatment.'));
    });
  }
  function exportLib(scope: string, format: 'vault' | 'csv') {
    if (format === 'vault') {
      modal({ kind: 'saveLib', scope });
      return;
    }
    void run(t('Speichern …', 'Salvataggio …', 'Saving …'), () =>
      download(new TextEncoder().encode(toCsv(scopeTerms(scope))), 'pseudodoc-bibliothek.csv', 'text/csv'));
  }
  function save(d: Doc, h: Hit[], project = p) {
    void run(
      t('Enddatei wird erstellt und unabhängig geprüft …', 'Creazione e verifica del file finale …', 'Creating and verifying the final file …'),
      async () => {
        await exportOne(d, h, project);
        say(t('Geprüfte Datei exportiert.', 'File verificato ed esportato.', 'Verified file exported.'));
      },
      t(
        'Die Enddatei konnte nicht unabhängig bestätigt werden. Export gesperrt.',
        'Verifica indipendente del file non riuscita. Esportazione bloccata.',
        'Independent verification failed. Export blocked.',
      ),
    );
  }
  async function exportOne(d: Doc, h: Hit[], project: Project) {
    if (d.imported && (!project.models.length || !project.models.every((m) => d.modelResults?.[m]))) throw Error('model');
    // Paket 3: Namen gemäß Wahl im Dialog; dieselben Treffer prüft der Endprüfer.
    const out = fileHits(d, h, project),
      bytes = await exportDocument(d, out),
      ext = d.format === 'PDF' ? 'pdf' : 'docx';
    await download(
      bytes,
      downloadName(d.name, ext),
      d.format === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    change(
      (pr) =>
        // H1/HOCH-2: Platzhalter in der exportierten Datei zählen als herausgegeben.
        emit(
          {
            ...pr,
            docs: pr.docs.map((x) =>
              x.id === d.id ? { ...x, lastExport: new Date().toISOString(), exportSig: outputSig(d, out) } : x,
            ),
          },
          d,
          h,
          'file',
        ),
      project.id,
      false,
    );
  }
  /** Paket 6: Stapelweitergabe zuerst als Übersicht; der Lauf setzt nach einem Fehler fort. */
  const exportAll = (docs: Doc[]) => setBatch({ ids: docs.map((d) => d.id), results: null });
  function runBatch() {
    if (!batch) return;
    const ids = batch.ids,
      project = p;
    void run(
      plural(ids.length, t, ['Datei wird', 'Dateien werden'], ['file in', 'file in'], ['file is', 'files are']) +
        t(' erstellt und geprüft …', ' creazione e verifica …', ' being created and verified …'),
      async () => {
        const results: Record<string, string> = {};
        for (const id of ids) {
          const d = project.docs.find((x) => x.id === id);
          if (!d) continue;
          try {
            await exportOne(d, hitsFor(d, project, workspace.office), project);
            results[id] = 'ok';
          } catch (error) {
            results[id] = error instanceof SaveError
              ? t('Nicht gespeichert.', 'Non salvato.', 'Not saved.')
              : error instanceof Error && error.message === 'model'
                ? t('Erkennung unvollständig. Kein Download.', 'Riconoscimento incompleto. Nessun download.', 'Recognition incomplete. No download.')
                : error instanceof Error && error.message === 'blocked'
                  ? t('Layout nicht unabhängig prüfbar. Kein Download.', 'Layout non verificabile. Nessun download.', 'Layout cannot be verified. No download.')
                  : t(
                      'Datei konnte nicht erstellt oder bestätigt werden. Kein Download.',
                      'Impossibile creare o verificare il file. Nessun download.',
                      'The file could not be created or verified. No download.',
                    );
          }
        }
        setBatch({ ids, results });
        const ok = Object.values(results).filter((r) => r === 'ok').length;
        say(plural(ok, t, ['geprüfte Datei exportiert.', 'geprüfte Dateien exportiert.'], ['file verificato esportato.', 'file verificati esportati.'], ['verified file exported.', 'verified files exported.']));
      },
    );
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget),
      val = (k: string) => String(data.get(k) ?? '').trim();
    if (!pop) return;
    if (pop.kind === 'new') {
      if (!val('name')) return;
      // Farbe der Mappe wechselt reihum; die Region ist keine Nutzerangabe mehr (Paket 9).
      const region = (['south', 'north', 'italy'] as Pack[])[workspace.projects.filter((x) => !x.single).length % 3]!;
      const pr = emptyProject(val('name'), val('ref'), region, workspace.settings);
      setWorkspace((w) => ({ ...w, projects: [...w.projects, pr] }));
      setPid(pr.id);
      nav('project');
      return;
    }
    if (pop.kind === 'alias' && pop.entity) {
      const entity = pop.entity,
        alias = val('alias'),
        names = [
          ...new Set([
            entity.names[0]!,
            ...val('variants')
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
          ]),
        ];
      const reason = aliasProblem(p, workspace.projects, entity.id, alias);
      if (reason === 'taken') {
        setProblem(
          t(
            'Dieser Platzhalter ist bereits vergeben, in dieser oder einer anderen offenen Mappe.',
            'Questo segnaposto è già assegnato, in questo o in un altro fascicolo aperto.',
            'This placeholder is already in use, in this or another open folder.',
          ),
        );
        return;
      }
      if (reason || names.some((n) => n.length > 100) || names.length > 60) {
        setProblem(t('Platzhalter oder Schreibvarianten prüfen.', 'Verifica segnaposto e varianti.', 'Check the placeholder and spelling variants.'));
        return;
      }
      change((pr) => editParty(pr, entity.id, names, alias, val('mode') as Mode, workspace.office));
      modal(null);
      return;
    }
    const action = pop;
    setPassProblem('');
    if ((action.kind === 'save' || action.kind === 'saveLib') && data.get('pass') !== data.get('pass2')) {
      setPassProblem(t('Die Passwörter stimmen nicht überein.', 'Le password non coincidono.', 'The passwords do not match.'));
      return;
    }
    void run(
      t('Verschlüsselte Datei …', 'File cifrato …', 'Encrypted file …'),
      async () => {
        const pass = String(data.get('pass') ?? '');
        if (action.kind === 'save' || action.kind === 'saveLib') {
          const library = action.kind === 'saveLib',
            scope = action.scope ?? 'office',
            record = library ? { schema: 1, type: 'library', terms: scopeTerms(scope) } : projectRecord(p);
          if (new TextEncoder().encode(JSON.stringify(record)).length > 3_000_000) throw Error('size');
          const encrypted = await seal(record, pass);
          const filename =
            val('filename')
              .replace(/[^\p{L}\p{N} ._-]/gu, '_')
              .replace(/^\.+|\.+$/g, '')
              .trim() || (library ? 'Bibliothek' : 'Projektmappe');
          await download(encrypted, filename + (library ? '.pdlibrary' : '.pdpro'), 'application/octet-stream');
          if (!library) setWorkspace((w) => ({ ...w, projects: w.projects.map((x) => (x.id === p.id ? { ...x, unsaved: false } : x)) }));
          else if (scope === 'office') setOfficeDirty(false);
        } else {
          const record = await unseal(action.file!, pass);
          if (action.kind === 'openLib') {
            const r = record as { type?: string; terms?: unknown; schema?: number };
            if (r.type !== 'library' || r.schema !== 1) throw Error('kind');
            mergeTerms(action.scope ?? 'office', readTerms(r.terms));
          } else {
            let pr = indexProject(restore(record), workspace.office, labelsElsewhere(workspace.projects, ''));
            const target = comparable(pr);
            const equivalent = workspace.projects.find((x) =>
              x.id === pr.id
                ? comparable(x) === target
                : reopenedFrom.current.get(x.id) === pr.id && comparable({ ...x, id: pr.id, name: pr.name }) === target,
            );
            if (equivalent) {
              // Gleiche Fassung schon offen: herausgegebene Stellen aus der Datei übernehmen, keine zweite Mappe.
              const union = (a: Project['emitted'] = {}, b: Project['emitted'] = {}) =>
                Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((l) => [l, [...new Set([...(a[l] ?? []), ...(b[l] ?? [])])]]));
              setWorkspace((w) => ({
                ...w,
                projects: w.projects.map((x) => (x.id === equivalent.id ? { ...x, emitted: union(x.emitted, pr.emitted) } : x)),
              }));
              setPid(equivalent.id);
            } else {
              if (workspace.projects.some((x) => x.id === pr.id)) {
                const originalId = pr.id;
                pr = {
                  ...pr,
                  id: uuid(),
                  name: pr.name.slice(0, 75) + ' (' + t('gesicherte Fassung', 'versione salvata', 'saved version') + ')',
                };
                reopenedFrom.current.set(pr.id, originalId);
              }
              setWorkspace((w) => ({ ...w, projects: [...w.projects, pr] }));
              setPid(pr.id);
            }
            setView('project');
          }
        }
        modal(null);
        say(t('Vorgang abgeschlossen.', 'Operazione completata.', 'Operation completed.'));
      },
      action.kind === 'save' || action.kind === 'saveLib'
        ? (e: unknown) =>
            e instanceof Error && e.message === 'size'
              ? t(
                  'Sicherung nicht erstellt: Die Mappe ist größer als 3 MB. Teilen Sie die Dokumente auf mehrere Mappen auf.',
                  'Salvataggio non riuscito: il fascicolo supera 3 MB. Distribuisci i documenti su più fascicoli.',
                  'Save failed: the folder is larger than 3 MB. Split the documents across several folders.',
                )
              : t(
                  'Sicherung nicht erstellt. Bitte Passwort und Umfang prüfen.',
                  'Salvataggio non riuscito. Verifica password e dimensioni.',
                  'Save failed. Check the password and size.',
                )
        : t(
            'Datei oder Passwort konnte nicht bestätigt werden.',
            'Impossibile verificare il file o la password.',
            'The file or password could not be verified.',
          ),
    );
  }
  const modalTitle = pop
    ? {
        new: t('Neue Projektmappe', 'Nuovo fascicolo', 'New project folder'),
        search: t('Arbeitsbereich durchsuchen', 'Cerca nello spazio di lavoro', 'Search workspace'),
        alias: t('Partei bearbeiten', 'Modifica parte', 'Edit party'),
        save: t('Projektmappe sichern', 'Salva fascicolo', 'Save project folder'),
        open: t('Projektmappe öffnen', 'Apri fascicolo', 'Open project folder'),
        saveLib: t('Bibliothek exportieren', 'Esporta biblioteca', 'Export library'),
        openLib: t('Bibliothek importieren', 'Importa biblioteca', 'Import library'),
        help: t('Hilfe', 'Aiuto', 'Help'),
        relink: t('Originaldatei zuordnen', 'Ricollega il file originale', 'Relink original file'),
        import: exampleOnly ? t('Eigene Dateien öffnen', 'Apri i tuoi file', 'Open your own files') :
          pop.target === 'single'
            ? t('Dokument öffnen', 'Apri documento', 'Open document')
            : t('Dokumente hinzufügen', 'Aggiungi documenti', 'Add documents'),
        restore: t('KI-Antwort zurückführen', 'Reinserisci la risposta dell’IA', 'Restore AI answer'),
      }[pop.kind]
    : '';
  // Importknöpfe bleiben gesperrt, bis die Erkennung bereit ist (auch im ersten Bild nach dem Öffnen).
  const blocked = preparing || !liveReady();
  const unavailable = startFailed || (desktop && !preparing && !liveReady() && !canPrepare());
  const back = () => (p.single ? nav('home') : open(p));
  const searchHits = (needle: string) =>
    workspace.projects.some(
      (pr) =>
        (!pr.single && normalize(pr.name + ' ' + pr.ref).includes(needle)) ||
        pr.docs.some((d) => normalize(d.name).includes(needle)) ||
        (!pr.single &&
          pr.entities.some(
            (e) =>
              (e.category === 'person' || e.category === 'org') &&
              (e.names.some((n) => normalize(n).includes(needle)) ||
                pr.register.some((x) => x.entity === e.id && normalize(x.label).includes(needle))),
          )),
    );
  /** Paket 9: Einzeldokument direkt auswählen; nur wenn die Erkennung noch vorbereitet werden muss, erscheint der Dialog. */
  const quick = () =>
    !liveReady()
      ? modal({ kind: 'import', target: 'single' })
      : pick('.pdf,.docx', (f) => receive(f, 'single'), true);
  return (
    <div className={'shell ' + view + '-shell' + (macDesktop ? ' mac-desktop' : '')}>
      <input
        ref={fileInput}
        type="file"
        hidden
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          if (f.length && !waitForModels()) {
            acceptPrivate();
            handler.current(f);
          }
        }}
      />
      {sidebar && (
        <button className="nav-scrim" aria-label={t('Navigation schließen', 'Chiudi navigazione', 'Close navigation')} onClick={() => showSidebar(false)} />
      )}
      <aside className={'sidebar ' + (sidebar ? 'shown' : '')}>
        <div className="brand">
          <span className="brand-symbol">
            <img src={logo} alt="" />
          </span>
          <strong>PseudoDoc</strong>
          {!desktop && <span className="pro">V2</span>}
        </div>
        <div className="nav-label">{t('Arbeitsbereich', 'Spazio di lavoro', 'Workspace')}</div>
        <nav aria-label={t('Arbeitsbereich', 'Spazio di lavoro', 'Workspace')}>
          {(
            [
              ['home', LayoutGrid],
              ['library', BookOpen],
              ['recognition', Gauge],
            ] as const
          ).map(([v, Icon]) => (
            <button
              key={v}
              className={view === v || (v === 'home' && ['project', 'document'].includes(view)) ? 'active' : ''}
              onClick={() => nav(v)}
            >
              <Icon />
              {title(v)}
            </button>
          ))}
        </nav>
        <div className="sidebar-divider" />
        <div className="sidebar-scroll">
        {view === 'document' && !p.single && (
          <>
            <div className="nav-label pin-heading">{t('In dieser Mappe', 'Nel fascicolo', 'In this folder')}</div>
            <nav className="doc-nav" aria-label={p.name}>
              {p.docs.map((d) => (
                <button key={d.id} aria-current={d.id === did ? 'page' : undefined} title={d.name}
                  onClick={() => open(p, d)}>
                  <FileText className={d.format} />
                  <span>{d.name.replace(/\.(pdf|docx)$/i, '')}<small>{d.format}</small></span>
                </button>
              ))}
            </nav>
            <div className="sidebar-divider" />
          </>
        )}
        {workspace.projects.some((item) => item.pinned) && <>
        <div className="nav-label pin-heading">
          {t('Angeheftet', 'Preferiti', 'Pinned')}
          <Star size={13} />
        </div>
        <nav className="pinned-nav" aria-label={t('Angeheftete Mappen', 'Fascicoli preferiti', 'Pinned folders')}>
          {workspace.projects
            .filter((pr) => pr.pinned)
            .map((pr) => (
              <button key={pr.id} onClick={() => open(pr)}>
                <i className={'pin-dot ' + pr.color} />
                <span>{pr.name}</span>
              </button>
            ))}
        </nav>
        </>}
        </div>
        <div className="sidebar-bottom">
          <button className="side-open" onClick={quick}>
            <FilePlus2 />
            {t('Dokument öffnen …', 'Apri documento …', 'Open document …')}
          </button>
          <button
            className="side-open"
            onClick={() =>
              pick('.pdpro', ([file]) => {
                if (file) {
                  acceptPrivate();
                  modal({ kind: 'open', file });
                }
              })
            }
          >
            <FolderOpen />
            {t('Gesicherte Mappe öffnen …', 'Apri fascicolo salvato …', 'Open saved folder …')}
          </button>
          <div className="sidebar-divider" />
          <div className="device">
            <span>
              <ShieldCheck />
            </span>
            <div>
              <b>{t('Lokal verarbeitet', 'Elaborazione locale', 'Local processing')}</b>
              <small>
                <i />
                {t('Ohne Cloud', 'Senza cloud', 'No cloud')}
              </small>
            </div>
          </div>
        </div>
      </aside>
      <div className="mainframe">
        <header className="topbar">
          <button className="icon-btn mobile-menu" onClick={() => showSidebar(true)} aria-label={t('Menü öffnen', 'Apri menu', 'Open menu')}>
            <Menu />
          </button>
          <div className="crumb">
            {view === 'home' ? (
              <b>{title('home')}</b>
            ) : (
              <button onClick={() => nav('home')}>{title('home')}</button>
            )}
            {(view === 'project' || view === 'document') && !p.single && (
              <>
                <ChevronRight />
                {view === 'project' ? <b>{p.name}</b> : <button onClick={() => open(p)}>{p.name}</button>}
              </>
            )}
            {view === 'document' && (
              <>
                <ChevronRight />
                <b>{doc?.name}</b>
              </>
            )}
            {(view === 'library' || view === 'recognition') && (
              <>
                <ChevronRight />
                <b>{title(view)}</b>
              </>
            )}
          </div>
          <div className="top-tools">
            <button className="search-trigger" title={t('Mappen, Dateien und Parteien finden', 'Cerca fascicoli, file e parti', 'Find folders, files and parties')} onClick={() => modal({ kind: 'search' })}>
              <Search />
              <span>{t('Arbeitsbereich durchsuchen', 'Cerca nello spazio', 'Search workspace')}</span>
              <kbd>{keyLabel('K', t)}</kbd>
            </button>
            <label className="language">
              <Globe2 />
              <select aria-label={t('Sprache', 'Lingua', 'Language')} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
                <option value="de">DE</option>
                <option value="it">IT</option>
                <option value="en">EN</option>
              </select>
            </label>
            <button className="icon-btn" aria-label={t('Hilfe', 'Aiuto', 'Help')} onClick={() => modal({ kind: 'help' })}>
              <HelpCircle />
            </button>
          </div>
        </header>
        <main
          key={view + '/' + p.id}
          className={view === 'document' ? 'review-main' : ''}
          onDragOver={(e) => {
            if (view === 'project' || view === 'home') e.preventDefault();
          }}
          onDrop={(e) => {
            if (view !== 'project' && view !== 'home') return;
            e.preventDefault();
            if (waitForModels()) return;
            if (!liveReady()) {
              modal({ kind: 'import', target: view === 'project' ? p.id : 'single' });
              return;
            }
            const entries = [...e.dataTransfer.items].flatMap((i) => {
                const entry = i.webkitGetAsEntry?.();
                return entry ? [entry] : [];
              }),
              files = Array.from(e.dataTransfer.files),
              target = view === 'project' ? p.id : 'single';
            acceptPrivate();
            void dropped(entries, files).then((list) => receive(list, target));
          }}
        >
          {view === 'home' && (
            <Dashboard
              projects={workspace.projects}
              t={t}
              recent={recent}
              exampleOnly={exampleOnly}
              settings={workspace.settings}
              setSettings={setSettings}
              starting={blocked}
              startFailed={unavailable}
              openSaved={() => pick('.pdpro', ([file]) => { if (file) modal({ kind: 'open', file }); })}
              open={open}
              pin={pin}
              office={workspace.office}
              create={() => modal({ kind: 'new' })}
              quick={quick}
              quickWithCategories={() => modal({ kind: 'import', target: 'single', categories: true })}
            />
          )}
          {view === 'project' && (
            <ProjectView
              p={p}
              t={t}
              office={workspace.office}
              open={open}
              pin={() => pin(p)}
              add={() => modal({ kind: 'import', target: p.id })}
              save={() => modal({ kind: 'save' })}
              edit={(entity) => modal({ kind: 'alias', entity })}
              restore={() => modal({ kind: 'restore' })}
              rename={(name) => change((pr) => ({ ...pr, name }), p.id)}
              remove={(d) => {
                const index = p.docs.findIndex((x) => x.id === d.id);
                change((pr) => ({ ...pr, docs: pr.docs.filter((x) => x.id !== d.id) }), p.id);
                say(t(quote(d.name, t) + ' aus der Mappe entfernt.', quote(d.name, t) + ' rimosso dal fascicolo.', quote(d.name, t) + ' removed from folder.'));
                setToastAction({
                  label: t('Rückgängig', 'Annulla', 'Undo'),
                  run: () => change((pr) => ({ ...pr, docs: [...pr.docs.slice(0, index), d, ...pr.docs.slice(index)] }), p.id),
                });
              }}
              exportAll={exportAll}
              initialTab={projectTab}
              change={(fn) => change(fn, p.id)}
            />
          )}
          {view === 'document' && doc && (
            <Review
              key={p.id}
              doc={doc}
              p={p}
              office={workspace.office}
              t={t}
              change={change}
              save={save}
              back={back}
              backLabel={p.single ? t('Start', 'Inizio', 'Home') : p.name}
              others={workspace.projects.filter((x) => x.id !== p.id)}
            />
          )}
          {view === 'library' && (
            <Library
              projects={workspace.projects}
              office={workspace.office}
              t={t}
              scope={libScope}
              setScope={setLibScope}
              setTerms={setTerms}
              importLib={importLib}
              exportLib={exportLib}
            />
          )}
          {view === 'recognition' && <Recognition settings={workspace.settings} t={t} set={setSettings} />}
        </main>
        <footer className="statusbar">
          <span role="status">
            <i />
            {preparing
              ? t('Erkennung wird vorbereitet …', 'Preparazione del riconoscimento …', 'Preparing recognition …')
              : unavailable
                ? startError
                : t('Dokumente bleiben auf diesem Gerät', 'I documenti restano su questo dispositivo', 'Documents stay on this device')}
          </span>
          <span>{desktop ? (macDesktop ? 'macOS' : 'Windows') + ' | ' + process.env.PSEUDODOC_VERSION : <>{exampleOnly ? t('Beispielmodus', 'Modalità esempio', 'Sample mode') : 'PseudoDoc Desktop'} / V2</>}</span>
        </footer>
      </div>
      {pop && (
        <Dialog
          key={pop.kind}
          title={modalTitle}
          wide={pop.kind === 'restore'}
          closeLabel={t('Schließen', 'Chiudi', 'Close')}
          close={() => {
            if (!lock.current) modal(null);
          }}
        >
          {pop.kind === 'search' ? (
            <>
              <input
                autoFocus
                value={q}
                onChange={(e) => query(e.target.value)}
                aria-label={modalTitle}
                placeholder={t('Mappe, Aktenzeichen oder Dokument …', 'Fascicolo, riferimento o documento …', 'Folder, reference or document …')}
              />
              <div className="search-results">
                {workspace.projects.flatMap((pr) => {
                  const needle = normalize(q),
                    match = !pr.single && normalize(pr.name + ' ' + pr.ref).includes(needle);
                  return [
                    ...(match
                      ? [
                          <button key={pr.id} onClick={() => open(pr)}>
                            <Folder />
                            <span>
                              {pr.name}
                              <small>{pr.ref}</small>
                            </span>
                          </button>,
                        ]
                      : []),
                    ...(pr.single || !needle
                      ? []
                      : pr.entities
                          .filter(
                            (e) =>
                              (e.category === 'person' || e.category === 'org') &&
                              (e.names.some((n) => normalize(n).includes(needle)) ||
                                pr.register.some((x) => x.entity === e.id && normalize(x.label).includes(needle))),
                          )
                          .slice(0, 8)
                          .map((e) => (
                            <button
                              key={pr.id + '/' + e.id}
                              onClick={() => {
                                open(pr);
                                setProjectTab('parties');
                              }}
                            >
                              <Users />
                              <span>
                                {e.names[0]} <code>[{placeholder(e, pr, 'DE')}]</code>
                                <small>{pr.name}</small>
                              </span>
                            </button>
                          ))),
                    ...pr.docs
                      .filter((d) => needle && normalize(d.name).includes(needle))
                      .map((d) => (
                        <button key={pr.id + d.id} onClick={() => open(pr, d)}>
                          <FileText />
                          <span>
                            {d.name}
                            <small>{pr.single ? t('Einzeldokument', 'Documento singolo', 'Single document') : pr.name}</small>
                          </span>
                        </button>
                      )),
                  ];
                })}
                {!!normalize(q) && !searchHits(normalize(q)) && (
                  <p className="muted">{t('Keine Treffer.', 'Nessun risultato.', 'No results.')}</p>
                )}
              </div>
            </>
          ) : pop.kind === 'import' && exampleOnly ? (
            <div className="launch-help">
              <p>{t('Sie arbeiten im Beispielmodus. Für eigene Dokumente benötigt PseudoDoc die lokalen Sprachmodelle.',
                'Sei in modalità esempio. Per i tuoi documenti occorrono i modelli locali.',
                'You are in sample mode. Your own documents require the local language models.')}</p>
              <ol>
                <li>{t('Im Ordner dieser HTML-Datei den Starter mit einem Doppelklick öffnen.',
                  'Nella cartella di questo file HTML fai doppio clic sul programma di avvio.',
                  'Double-click the launcher in the folder containing this HTML file.')}
                  <div><code>Start.command</code> macOS</div>
                  <div><code>Start.cmd</code> Windows</div>
                </li>
                <li>{t('Das Terminal offen lassen und im neuen Browserfenster warten, bis die Erkennung bereit ist.',
                  'Lascia aperto il terminale e attendi che il riconoscimento sia pronto nella nuova finestra del browser.',
                  'Leave the terminal open. Wait for recognition to be ready in the new browser window.')}</li>
              </ol>
              <p className="muted small">{t('Erfordert Node.js und den Ordner runtime. Zum Testen nur fiktive Dokumente verwenden.',
                'Richiede Node.js e la cartella runtime. Usa solo documenti fittizi per i test.',
                'Requires Node.js and the runtime folder. Use fictional documents for testing.')}</p>
            </div>
          ) : pop.kind === 'import' ? (
            <div className="import">
              <p className="muted">
                {pop.target === 'single'
                  ? t(
                      'Jede Datei wird als Einzeldokument geöffnet. Platzhalter gelten nur innerhalb des Dokuments.',
                      'Ogni file si apre come documento singolo. I segnaposto valgono solo nel documento.',
                      'Each file opens as a single document. Placeholders apply within that document only.',
                    )
                  : t(
                      'Die Dokumente werden lokal analysiert. Bekannte Parteien der Mappe erhalten dieselben Platzhalter.',
                      'I documenti vengono analizzati localmente. Le parti note ricevono gli stessi segnaposto.',
                      'Documents are analysed locally. Known parties in this folder keep their placeholders.',
                    )}
              </p>
              <div className="import-options">
                <button disabled={blocked} onClick={() => pick('.pdf,.docx', (f) => receive(f, pop.target!), true)}>
                  <FilePlus2 />
                  <b>{t('Dateien', 'File', 'Files')}</b>
                  <small>PDF{' | '}Word</small>
                </button>
                {pop.target !== 'single' && (
                <button disabled={blocked} onClick={() => pick('', (f) => receive(f, pop.target!), true, true)}>
                  <FolderTree />
                  <b>{t('Ordner', 'Cartella', 'Folder')}</b>
                  <small>{t('inkl. Unterordner', 'con sottocartelle', 'incl. subfolders')}</small>
                </button>
                )}
                {pop.target !== 'single' && (
                <button disabled={blocked} onClick={() => pick('.zip', (f) => receive(f, pop.target!))}>
                  <FileArchive />
                  <b>{t('ZIP-Archiv', 'Archivio ZIP', 'ZIP archive')}</b>
                  <small>{t('wird lokal entpackt', 'estratto localmente', 'extracted locally')}</small>
                </button>
                )}
              </div>
              <details className="only-pick" open={only.length > 0 || pop.categories}>
                <summary>
                  {t('Nur bestimmte Kategorien schwärzen (optional)', 'Oscura solo alcune categorie (facoltativo)', 'Redact only some categories (optional)')}
                  {only.length > 0 && (
                    <small>
                      {SEP}
                      {only.map((c) => categoryShort(c, t)).join(', ')}
                    </small>
                  )}
                </summary>
                <p className="muted small">
                  {t(
                    'Alles wird erkannt. Geschwärzt werden nur die gewählten Kategorien, alle übrigen Fundstellen bleiben sichtbar. Im Editor lassen sich weitere hinzufügen.',
                    'Tutto viene riconosciuto. Vengono oscurate solo le categorie scelte, le altre occorrenze restano visibili. Nell’editor puoi aggiungerne altre.',
                    'Everything is detected. Only the chosen categories are redacted; all other findings stay visible. You can add more in the editor.',
                  )}
                </p>
                <fieldset className="cat-pick" aria-label={t('Kategorien zum Schwärzen', 'Categorie da oscurare', 'Categories to redact')}>
                  {categories.map((c) => (
                    <label key={c}>
                      <input
                        type="checkbox"
                        checked={only.includes(c)}
                        onChange={() => setOnly((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}
                      />
                      <i className={'entity-dot ' + c} />
                      <span>{categoryShort(c, t)}</span>
                    </label>
                  ))}
                </fieldset>
              </details>
              <p className="muted small">
                {blocked && !preparing ? startError : blocked
                  ? t('Erkennung wird vorbereitet …', 'Preparazione del riconoscimento …', 'Preparing recognition …')
                  : t(
                      'Bis 20 Dateien | je Datei bis 10 MB | oder Dateien direkt ins Fenster ziehen.',
                      'Fino a 20 file | 10 MB per file | oppure trascinali nella finestra.',
                      'Up to 20 files | 10 MB per file | or drag files into the window.',
                    )}
              </p>
              {problem && (
                <p className="error" role="alert">
                  {problem}
                </p>
              )}
            </div>
          ) : pop.kind === 'restore' ? (
            <RestorePanel
              p={p}
              t={t}
              office={workspace.office}
              language={p.docs[0]?.language ?? 'DE'}
              others={workspace.projects.filter((x) => x.id !== p.id)}
            />
          ) : pop.kind === 'relink' ? (
            <>
              <p>{pop.doc?.name}</p>
              <p className="muted">
                {t(
                  'Der Fingerabdruck muss zur gespeicherten Originalfassung passen.',
                  'L’impronta deve corrispondere alla versione originale.',
                  'The original must match the saved fingerprint.',
                )}
              </p>
              {blocked && <p className="notice">{t('Bitte den lokalen Modellstarter öffnen und die Erkennung abwarten.', 'Avvia i modelli in locale e attendi.', 'Start the local models and wait until ready.')}</p>}
              <button disabled={blocked} className="primary" onClick={() => pick('.pdf,.docx', (files) => receive(files, p.id, pop.doc))}>
                <FolderOpen />
                {t('Original auswählen', 'Scegli originale', 'Choose original')}
              </button>
              {problem && (
                <p className="error" role="alert">
                  {problem}
                </p>
              )}
            </>
          ) : pop.kind === 'help' ? (
            <div className="help">
              <p className="subnote">
                <ShieldCheck />
                {t(
                  'Dokumente werden ausschließlich auf diesem Gerät verarbeitet. Gesicherte Mappen und Bibliotheken sind passwortverschlüsselt.',
                  'I documenti vengono elaborati solo su questo dispositivo. Fascicoli e biblioteche salvati sono cifrati con password.',
                  'Documents are processed on this device only. Saved folders and libraries are password-encrypted.',
                )}
              </p>
              <h3>{t('Tastenkürzel', 'Scorciatoie', 'Shortcuts')}</h3>
              <dl className="keys">
                <dt>{keyLabel('K', t)}</dt>
                <dd>{t('Suchen', 'Cerca', 'Search')}</dd>
                <dt>{keyLabel('F', t)}</dt>
                <dd>{t('Text im Dokument oder in der Mappe suchen', 'Cerca nel documento o nel fascicolo', 'Find text in document or folder')}</dd>
                <dt>{keyLabel('Z', t)}</dt>
                <dd>{t('Rückgängig', 'Annulla', 'Undo')}</dd>
                <dt>{keyLabel('Z', t, true)}</dt>
                <dd>{t('Wiederholen', 'Ripeti', 'Redo')}</dd>
                <dt>F8</dt>
                <dd>{t('Nächste Fundstelle (mit Umschalt: vorherige)', 'Occorrenza successiva (con Maiusc: precedente)', 'Next finding (with Shift: previous)')}</dd>
                <dt>1 | 2 | 3</dt>
                <dd>{t('Pseudonym | Schwärzen | Sichtbar für die gewählte Stelle', 'Pseudonimo | Oscura | Visibile per l’occorrenza scelta', 'Pseudonym | Redact | Visible for the selected finding')}</dd>
                <dt>Esc</dt>
                <dd>{t('Karte oder Dialog schließen', 'Chiudi scheda o dialogo', 'Close card or dialog')}</dd>
              </dl>
              <p className="muted small">
                {t(
                  'Die Erkennung kann Stellen übersehen. In der Vorschau sehen Sie, was sichtbar bleibt.',
                  'Il riconoscimento può non rilevare tutto. Verifica il risultato prima di condividerlo.',
                  'Recognition can miss passages. Review the result before sharing.',
                )}
              </p>
            </div>
          ) : (
            <form onSubmit={submit}>
              {pop.kind === 'new' ? (
                <>
                  <label>
                    {t('Name der Mappe', 'Nome del fascicolo', 'Folder name')}
                    <input name="name" required maxLength={100} autoFocus placeholder={t('z. B. Akte Morgenrot', 'p. es. Pratica Aurora', 'e.g. Project Dawn')} />
                  </label>
                  <label>
                    {t('Aktenzeichen (optional)', 'Riferimento (facoltativo)', 'Reference (optional)')}
                    <input name="ref" maxLength={60} />
                  </label>

                </>
              ) : pop.kind === 'alias' && pop.entity ? (
                <>
                  <strong>{pop.entity.names[0]}</strong>
                  <label>
                    {t('Eigener Platzhalter (optional)', 'Segnaposto personalizzato (facoltativo)', 'Custom placeholder (optional)')}
                    <input
                      autoFocus
                      name="alias"
                      maxLength={50}
                      defaultValue={pop.entity.customAlias ? pop.entity.alias : ''}
                      placeholder={placeholder(pop.entity, p, 'DE')}
                    />
                  </label>
                  <label>
                    {t('Schreibvarianten | eine je Zeile', 'Varianti | una per riga', 'Spelling variants | one per line')}
                    <textarea name="variants" rows={3} defaultValue={pop.entity.names.join('\n')} />
                  </label>
                  <label>
                    {t('Vorgabe in dieser Mappe', 'Predefinito nel fascicolo', 'Folder default')}
                    <select name="mode" defaultValue={pop.entity.mode}>
                      {(['alias', 'redact', 'keep'] as Mode[]).map((m) => (
                        <option key={m} value={m}>
                          {modeName(m, t)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="muted">
                    {t(
                      'Leer lassen für den automatischen Platzhalter. Varianten gelten in der ganzen Mappe, einzelne Entscheidungen bleiben vorrangig.',
                      'Lascia vuoto per il segnaposto automatico. Le varianti valgono nel fascicolo; prevalgono le scelte individuali.',
                      'Leave empty for the automatic placeholder. Variants apply across the folder; individual decisions take precedence.',
                    )}
                  </p>
                </>
              ) : (
                <>
                  <p>
                    {pop.kind === 'save'
                      ? t(
                          'Gesichert werden Zuordnungen, Entscheidungen und Dokumentverweise. Die Originale bleiben in ihrem Ordner.',
                          'Vengono salvati associazioni, scelte e riferimenti. Gli originali restano nella loro cartella.',
                          'Mappings, decisions and document references are saved. Originals stay in their folder.',
                        )
                      : pop.kind === 'saveLib'
                        ? t(
                            'Die Bibliothek wird als passwortgeschützte Datei exportiert. Teilen Sie das Passwort auf einem anderen Weg.',
                            'La biblioteca viene esportata come file protetto da password. Condividi la password per un altro canale.',
                            'The library is exported as a password-protected file. Share the password through another channel.',
                          )
                        : pop.file?.name}
                  </p>
                  <label>
                    {t('Passwort | mindestens 10 Zeichen', 'Password | almeno 10 caratteri', 'Password | at least 10 characters')}
                    <input name="pass" type="password" autoFocus required minLength={10} maxLength={256} autoComplete="off" />
                  </label>
                  {(pop.kind === 'save' || pop.kind === 'saveLib') && (
                    <>
                      <label>
                        {t('Passwort wiederholen', 'Ripeti la password', 'Repeat password')}
                        <input
                          name="pass2"
                          type="password"
                          required
                          minLength={10}
                          maxLength={256}
                          autoComplete="off"
                          aria-invalid={!!passProblem}
                          aria-describedby={passProblem ? 'pass-problem' : undefined}
                        />
                      </label>
                      {passProblem && (
                        <p className="error field-error" id="pass-problem" role="alert">
                          {passProblem}
                        </p>
                      )}
                      <p className="muted small">
                        {t(
                          'Ohne dieses Passwort lässt sich die Datei nicht öffnen.',
                          'Senza questa password il file non si apre.',
                          'Without this password the file cannot be opened.',
                        )}
                      </p>
                    </>
                  )}
                </>
              )}
              {(pop.kind === 'save' || pop.kind === 'saveLib') && (
                <label>
                  {t('Dateiname', 'Nome del file', 'File name')}
                  <input
                    name="filename"
                    required
                    maxLength={80}
                    defaultValue={
                      pop.kind === 'save'
                        ? p.ref || 'Projektmappe'
                        : pop.scope === 'office' || !pop.scope
                          ? t('Kanzleibibliothek', 'Biblioteca studio', 'Firm library')
                          : (workspace.projects.find((x) => x.id === pop.scope)?.name ?? 'Bibliothek')
                    }
                  />
                </label>
              )}
              {problem && (
                <p className="error" role="alert">
                  {problem}
                </p>
              )}
              <div className="dialog-actions">
                <button type="button" className="secondary" onClick={() => modal(null)}>
                  {t('Abbrechen', 'Annulla', 'Cancel')}
                </button>
                <button className="primary">
                  {pop.kind === 'new'
                    ? t('Mappe anlegen', 'Crea fascicolo', 'Create folder')
                    : pop.kind === 'open'
                      ? t('Öffnen', 'Apri', 'Open')
                      : pop.kind === 'openLib'
                        ? t('Importieren', 'Importa', 'Import')
                        : pop.kind === 'saveLib'
                          ? t('Exportieren', 'Esporta', 'Export')
                          : t('Speichern', 'Salva', 'Save')}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
      {batch && view === 'project' && (
        <BatchDialog
          p={p}
          docs={batch.ids.flatMap((id) => p.docs.filter((d) => d.id === id))}
          office={workspace.office}
          t={t}
          results={batch.results}
          setNames={(d, v) => change((pr) => ({ ...pr, docs: pr.docs.map((x) => (x.id === d.id ? { ...x, fileNames: v } : x)) }))}
          open={(d) => {
            setBatch(null);
            open(p, d);
          }}
          run={runBatch}
          close={() => setBatch(null)}
        />
      )}
      {busy && (
        <Dialog title={busy} closeLabel={t('Schließen', 'Chiudi', 'Close')}>
          <div className="working" role="status">
            <i />
          </div>
        </Dialog>
      )}
      {toast && !busy && (
        <div className="toast" role="status">
          {toast}
          {toastAction && (
            <button
              className="toast-action"
              onClick={() => {
                toastAction.run();
                say('');
              }}
            >
              {toastAction.label}
            </button>
          )}
          <button aria-label={t('Hinweis schließen', 'Chiudi avviso', 'Dismiss notice')} onClick={() => say('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

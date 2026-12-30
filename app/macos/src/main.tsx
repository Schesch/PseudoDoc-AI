import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookOpen,
  FilePlus2,
  Folders,
  Globe,
  House,
  ScanSearch,
  Search,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import logoOnDark from '../../../src/brand/pseudodoc-logo-on-dark.svg';
import logo from '../../../src/brand/pseudodoc-symbol.svg';
import { warmImageCodecs } from '../../../src/docx/media';
import { downloadName } from '../../../src/export/download-name';
import { acceptPrivate, prepareModels } from '../../pro/src/live';
import { download } from '../../pro/src/files';
import { normalize, type Locale, type Term } from '../../pro/src/types';
import {
  defaults,
  folder,
  processBatch,
  reason,
  translator,
  type Data,
  type Entry,
  type Folder,
  type Options,
  type Failure,
  type Rules,
} from './core';
import { Workspace, type View, type Request } from './Workspace';
import { Confirm } from './Confirm';
import { Editor } from './Editor';
import { Library } from './Library';
import { Detection, Settings } from './Preferences';
import { Export } from './Preview';
import { produce } from './output';
import { runJob, phaseName } from './jobs';
import {
  AuthorLink,
  call,
  pick,
  inputs,
  problem,
  Popup,
  type NativeStatus,
  type Summary,
  type NativeJob,
} from './shared';

const blank = (): Data => ({ version: 2, preferences: defaults(), projects: [], office: [] });
const root = createRoot(document.getElementById('root')!);
const submenu = (v: View) => v === 'home' || v === 'projects';
type Pending = { bytes: Uint8Array; d: Entry; resolve: (pass: boolean) => void };
function App({ initial, storage }: { initial: Data; storage: NativeStatus }) {
  const [data, setData] = useState(initial),
    latest = useRef(data),
    [info, setInfo] = useState(storage);
  const [view, setView] = useState<View>('home'),
    [query, search] = useState(''),
    [pid, setP] = useState(''),
    [docId, setDoc] = useState('');
  const [status, feedback] = useState('saved'),
    seq = useRef(0),
    persisted = useRef(0),
    [work, stage] = useState(''),
    [job, active] = useState(''),
    [progress, notify] = useState('');
  const [summary, report] = useState<Summary>(),
    [details, show] = useState(false),
    [errors, issues] = useState<Failure[]>([]);
  const [request, dialog] = useState<Request>(),
    [output, preview] = useState<Entry>(),
    [pending, approve] = useState<Pending>();
  const o = data.preferences,
    t = translator(o.locale),
    projects = data.projects.filter((p) => !p.single);
  const project = projects.find((x) => x.id === pid),
    parent = docId ? data.projects.find((x) => x.docs.some((d) => d.id === docId)) : undefined;
  const doc = parent?.docs.find((d) => d.id === docId);
  const labels = {
    home: t('Start', 'Inizio', 'Home'),
    projects: t('Projekte', 'Progetti', 'Projects'),
    library: t('Bibliotheken', 'Biblioteche', 'Libraries'),
    detection: t('Erkennung', 'Riconoscimento', 'Detection'),
    settings: t('Einstellungen', 'Impostazioni', 'Settings'),
  };
  const icons = { home: House, projects: Folders, library: BookOpen, detection: ScanSearch, settings: Settings2 };
  const locked = !!(work || job);
  const state =
    status === 'saved'
      ? t('Lokal gespeichert', 'Salvato localmente', 'Saved locally')
      : status === 'saving'
        ? t('Speichern …', 'Salvataggio …', 'Saving…')
        : t('Nicht gespeichert', 'Non salvato', 'Not saved');
  function commit(next: Data) {
    latest.current = next;
    setData(next);
    feedback('saving');
    const token = ++seq.current;
    void call<{ size: number }>('save', { data: next, seq: token })
      .then((result) => {
        if (token !== seq.current) return;
        setInfo((i) => ({ ...i, size: result.size }));
        persisted.current = token;
        feedback('saved');
      })
      .catch(() => {
        if (token === seq.current) feedback('error');
      });
  }
  function options(preferences: Options) {
    commit({ ...latest.current, preferences });
  }
  const rules = (main: Rules) => options({ ...o, main });
  function replace(p: Folder) {
    const current = latest.current;
    commit({ ...current, projects: [p, ...current.projects.filter((q) => q.id !== p.id)] });
  }
  function update(d: Entry, serial?: Folder['serial']) {
    const p = latest.current.projects.find((x) => x.docs.some((item) => item.id === d.id));
    if (p)
      replace({
        ...p,
        changed: Date.now(),
        serial: serial ?? p.serial,
        docs: p.docs.map((item) => (item.id === d.id ? d : item)),
      });
  }
  function saved(d: Entry) {
    const current = latest.current.projects.flatMap((p) => p.docs).find((item) => item.id === d.id);
    if (current)
      update({
        ...current,
        exported: d.revision,
        changed: current.revision === d.revision ? Date.now() : current.changed,
      });
  }
  function terms(id: string, list: Term[]) {
    const current = latest.current;
    if (!id) commit({ ...current, office: list });
    else {
      const p = current.projects.find((x) => x.id === id);
      if (p) replace({ ...p, terms: list, changed: Date.now() });
    }
  }
  function navigate(next: View, project?: Folder) {
    setView(next);
    setP(project?.id ?? '');
    setDoc('');
    search('');
  }
  const selected = (p: Folder) => {
    navigate(view === 'projects' ? 'projects' : 'home', p.single ? undefined : p);
  };
  function ask(r: Request) {
    if (r.kind === 'import')
      void pick('.pdpro').then(([file]) => {
        if (file) dialog({ ...r, file });
      });
    else dialog(r);
  }
  async function settings(kind: string) {
    try {
      if (kind === 'uninstall') {
        if (locked || status !== 'saved') issues([{ name: 'PseudoDoc', error: 'busy' }]);
        else await call('uninstall');
        return;
      }
      if (kind === 'clear') {
        if (locked) issues([{ name: 'Finder', error: 'busy' }]);
        else dialog({ kind: 'clear' });
        return;
      }
      if (kind === 'login') {
        const login = await call<boolean>('login', !info.login);
        setInfo((i) => ({ ...i, login }));
        return;
      }
      const change = await call<Pick<NativeStatus, 'destination' | 'writable'>>(kind);
      setInfo((i) => ({ ...i, ...change }));
      if (kind === 'reset') {
        if (info.login) await settings('login');
        options({ ...defaults(), locale: o.locale });
      }
    } catch {
      issues([{ name: 'PseudoDoc', error: 'write' }]);
    }
  }
  function remove(r: Request) {
    const current = latest.current,
      { p, d } = r;
    if (!p) {
      if (locked) {
        issues([{ name: 'Finder', error: 'busy' }]);
        return;
      }
      navigate('home');
      report(undefined);
      preview(undefined);
      issues([]);
      show(false);
      commit(blank());
      void call('clear');
      void call<Pick<NativeStatus, 'destination' | 'writable'>>('reset')
        .then((change) => setInfo((i) => ({ ...i, ...change })))
        .catch(() => issues([{ name: 'PseudoDoc', error: 'write' }]));
      if (info.login) void settings('login');
      return;
    }
    if (d && !p.single) replace({ ...p, docs: p.docs.filter((item) => item.id !== d.id), changed: Date.now() });
    else {
      commit({ ...current, projects: current.projects.filter((q) => q.id !== p.id) });
      if (pid === p.id) navigate(view);
    }
  }
  async function read(files?: File[]) {
    if (locked) return;
    const chosen = files ?? (await pick('.pdf,.docx,.dotx,.xml', true));
    if (!chosen.length) return;
    stage(phaseName('', t));
    try {
      if (!(await call('busy', true))) throw Error('busy');
      const list = await inputs(chosen);
      const into = project && !doc ? project : undefined;
      const groups = into ? [list] : list.map((item) => [item]);
      const imported: Folder[] = [],
        failures: Failure[] = [];
      for (const [index, group] of groups.entries()) {
        const p = into ? { ...into, serial: { ...into.serial } } : folder(group[0]!.name, o.locale, true);
        const result = await processBatch(group, p, data.office, o.main, async (phase, i) =>
          stage(phaseName(phase, t) + ' · ' + Math.min(index + i + 1, list.length) + ' / ' + list.length),
        );
        failures.push(...result.errors);
        if (result.docs.length) imported.push({ ...p, docs: [...p.docs, ...result.docs], changed: Date.now() });
      }
      if (imported.length) {
        const current = latest.current;
        commit({ ...current, projects: [...imported, ...current.projects.filter((x) => x.id !== into?.id)] });
        if (!into) navigate('home');
        if (chosen.length === 1) setDoc(imported[0]!.docs.at(-1)!.id);
      }
      if (failures.length) issues(failures);
    } catch (e) {
      issues([{ name: 'PseudoDoc', error: reason(e) }]);
    } finally {
      stage('');
      await call('busy', false);
    }
  }
  async function batch(p: Folder) {
    const failures: Failure[] = [];
    for (const [i, d] of p.docs.entries()) {
      stage(phaseName('produce', t) + ' · ' + (i + 1) + ' / ' + p.docs.length);
      try {
        const bytes = await produce(d, o.imageFallback);
        await download(
          bytes,
          downloadName(d.name, d.format === 'PDF' ? 'pdf' : 'docx'),
          'application/octet-stream',
        );
        saved(d);
      } catch (e) {
        if (reason(e) === 'cancelled') break;
        failures.push({ name: d.name, error: reason(e) });
      }
    }
    stage('');
    issues(failures);
  }
  const snapshots = useRef(new Map<string, Data>());
  const onEvent = useRef<(type: string, event: NativeJob | string) => void>(() => {});
  const decide = (pass: boolean) => {
    pending?.resolve(pass);
    approve(undefined);
  };
  onEvent.current = (type, event) => {
    if (type === 'queued' && typeof event === 'string') {
      const current = latest.current;
      const source = current.projects.find((p) => p.id === current.preferences.source);
      snapshots.current.set(event, { ...current, projects: source ? [{ ...source, docs: [] }] : [] });
      return;
    }
    if (type === 'job' && typeof event !== 'string') {
      const snapshot = snapshots.current.get(event.id) ?? latest.current;
      snapshots.current.delete(event.id);
      active(event.id);
      show(false);
      void runJob(event, snapshot, translator(snapshot.preferences.locale), {
        status: notify,
        preview: (d, bytes) => new Promise((resolve) => approve({ d, bytes, resolve })),
        keep: (p, edit) => {
          replace(p);
          if (edit) {
            navigate('home', p.single ? undefined : p);
            setDoc(p.docs[0]!.id);
          }
        },
      })
        .then((result) => {
          report(result);
          if (event.error && event.error !== 'cancel') show(true);
        })
        .catch(() => issues([{ name: 'Finder', error: 'write' }]))
        .finally(() => {
          active('');
          notify('');
        });
      return;
    }
    if (type === 'stop') {
      if (event === job) decide(false);
      return;
    }
    if (type === 'result') {
      show(true);
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    if (type === 'settings') navigate('settings');
    if (type === 'open') void read();
    if (type === 'new') ask({ kind: 'new' });
  };
  useEffect(() => window.mac.listen((kind, event) => onEvent.current(kind, event)), []);
  useEffect(() => {
    if (view !== 'settings') return;
    const refresh = () =>
      void call<{ notifications: number }>('notifications')
        .then((v) => setInfo((i) => ({ ...i, ...v })))
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 3500);
    return () => clearInterval(timer);
  }, [view]);
  useEffect(() => {
    document.documentElement.lang = o.locale;
    void call('ready', o);
  }, [o]);
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (persisted.current === seq.current) return;
      e.preventDefault();
      e.returnValue = false;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const result = summary
    ? (summary.cancel ? problem('cancel', t) + ' · ' : '') +
      summary.count +
      ' / ' +
      summary.total +
      ' ' +
      t('verarbeitet', 'elaborati', 'processed')
    : t('Noch kein Auftrag', 'Nessun lavoro', 'No jobs yet');
  const failures = (list: Failure[]) =>
    list.map(({ name, error }, i) => (
      <div key={i}>
        <strong>{name}</strong>
        <p>{problem(error, t)}</p>
      </div>
    ));
  const open = t('Dokument öffnen …', 'Apri documento …', 'Open document…');
  return (
    <div className={'mx-app mac-desktop' + (doc ? ' editing' : '')}>
      <aside className="sidebar">
        <div className="brand">
          <img src={logoOnDark} alt="PseudoDoc" height="28" />
        </div>
        <nav>
          {(Object.keys(labels) as View[]).map((k) => {
            const Icon = icons[k];
            return (
              <button key={k} className={view === k ? 'active' : ''} onClick={() => navigate(k)}>
                <Icon />
                {labels[k]}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <button className="side-open" disabled={locked} onClick={() => read()}>
            <FilePlus2 />
            {open}
          </button>
          <div className="device">
            <ShieldCheck />
            <div>
              <b>{t('Lokal verarbeitet', 'Elaborazione locale', 'Local processing')}</b>
              <small>{t('Ohne Cloud', 'Senza cloud', 'No cloud')}</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="mx-body">
        <div className="mx-line mx-bar">
          <b>{labels[view]}</b>
          {submenu(view) && !doc && data.projects.length > 0 && (
            <label className="mx-search">
              <Search />
              <input
                placeholder={t(
                  'Projekte und Dokumente suchen',
                  'Cerca progetti e documenti',
                  'Search projects and documents',
                )}
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
          )}
          <div className="push" />
          {status === 'error' ? (
            <button className="danger" title={problem('write', t)} onClick={() => commit(data)}>
              {state} · {t('Erneut versuchen', 'Riprova', 'Retry')}
            </button>
          ) : (
            !doc && <small>{state}</small>
          )}
          <Globe />
          <select
            aria-label={t('Sprache', 'Lingua', 'Language')}
            value={o.locale}
            onChange={(e) => options({ ...o, locale: e.target.value as Locale })}
          >
            <option value="de">DE</option>
            <option value="it">IT</option>
            <option value="en">EN</option>
          </select>
        </div>
        {doc && parent ? (
          <Editor
            key={doc.id}
            d={doc}
            p={parent}
            office={data.office}
            t={t}
            rules={o.main}
            raster={o.imageFallback}
            status={state}
            back={() => setDoc('')}
            update={update}
            saved={() => saved(doc)}
            library={(term, global) => {
              const list = global ? data.office : parent.terms;
              if (list.some((x) => normalize(x.name) === normalize(term.name))) return false;
              terms(global ? '' : parent.id, [...list, term]);
              return true;
            }}
          />
        ) : (
          <main className="mx-content" key={view + pid}>
            {!submenu(view) && <h1>{labels[view]}</h1>}
            {submenu(view) && (
              <Workspace
                t={t}
                data={data}
                query={query}
                view={view}
                project={project}
                rules={rules}
                select={(p) => navigate(view, p)}
                all={() => navigate('projects')}
                read={read}
                open={(d) => setDoc(d.id)}
                save={preview}
                batch={batch}
                ask={ask}
                locked={locked}
              />
            )}
            {view === 'library' && <Library t={t} projects={projects} office={data.office} commit={terms} />}
            {view === 'detection' && <Detection t={t} r={o.main} set={rules} />}
            {view === 'settings' && (
              <Settings t={t} o={o} info={info} projects={projects} set={options} action={settings} />
            )}
          </main>
        )}
        <footer className="mx-line">
          {job ? (
            <>
              {progress}
              <button onClick={() => call('cancel', { id: job })}>{t('Abbrechen', 'Annulla', 'Cancel')}</button>
            </>
          ) : (
            summary && <button onClick={() => show(true)}>Finder · {result} ↗</button>
          )}
          <span className="push">
            {t('Entwickelt von', 'Sviluppato da', 'Developed by')} <AuthorLink />
          </span>
        </footer>
      </div>
      {request && (
        <Confirm
          t={t}
          data={data}
          request={request}
          close={() => dialog(undefined)}
          remove={() => remove(request)}
          replace={(p) => {
            replace(p);
            selected(p);
          }}
        />
      )}
      {output && (
        <Export
          t={t}
          d={output}
          close={() => preview(undefined)}
          initial={o.imageFallback}
          saved={() => {
            saved(output);
            preview(undefined);
          }}
        />
      )}
      {work && (
        <Popup t={t} title={work} close={() => {}}>
          <progress />
        </Popup>
      )}
      {!!errors.length && (
        <Popup t={t} title={t('Hinweise', 'Avvisi', 'Issues')} close={() => issues([])}>
          {failures(errors)}
        </Popup>
      )}
      {details && (
        <Popup t={t} title={result} close={() => show(false)}>
          {summary?.folder && (
            <div className="mx-line">
              <button className="primary" onClick={() => call('reveal')}>
                {t('Ordner öffnen', 'Apri cartella', 'Open folder')}
              </button>
              <button
                className="secondary"
                onClick={async () => {
                  if (await call('copy')) report({ ...summary, copied: true });
                }}
              >
                {t('Dateien kopieren', 'Copia file', 'Copy files')}
              </button>
            </div>
          )}
          {summary?.copied && (
            <small>{t('In die Zwischenablage kopiert', 'Copiato negli appunti', 'Copied to clipboard')}</small>
          )}
          {failures(summary?.errors ?? [])}
        </Popup>
      )}
      {pending && (
        <Export
          t={t}
          d={pending.d}
          prepared={pending.bytes}
          initial={o.imageFallback}
          close={() => decide(false)}
          saved={() => decide(true)}
        />
      )}
    </div>
  );
}
async function start() {
  const t = translator(
    navigator.language.startsWith('it') ? 'it' : navigator.language.startsWith('de') ? 'de' : 'en',
  );
  const screen = (message: string) =>
    root.render(
      <div className="mx-loading stack">
        <img src={logo} alt="PseudoDoc" />
        <h2>{message}</h2>
      </div>,
    );
  screen(t('Lokale KI wird geladen …', 'Caricamento IA locale …', 'Loading local AI…'));
  try {
    await warmImageCodecs();
    await prepareModels();
    acceptPrivate();
  } catch {
    screen(problem('model', t));
    return;
  }
  try {
    const { data, ...info } = await call<NativeStatus>('load');
    root.render(
      <App
        initial={{ ...data, preferences: { ...defaults(), ...data.preferences } }}
        storage={{ ...info, data: blank() }}
      />,
    );
  } catch {
    screen(
      t(
        'Lokale Ablage nicht lesbar. Kopie sichern und Zugriffsrechte prüfen.',
        'Archivio illeggibile. Salva una copia e verifica i permessi.',
        'Cannot read local workspace. Back it up and check permissions.',
      ),
    );
  }
}
void start();

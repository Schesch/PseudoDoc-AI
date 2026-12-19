import { ProfilePicker } from './Library';
import { desktop } from './desktop';
import { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  MousePointer2,
  SlidersHorizontal,
  Clock3,
  FilePlus2,
  FileUp,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  Link2,
  List,
  Pencil,
  Plus,
  Search,
  Share2,
  Star,
  Undo2,
  Users,
} from 'lucide-react';
import { DocumentTable, ProjectCard, docState } from './ui';
import { hitsFor, placeholder, resolveSuggestion, strictest, suggestions, type Suggestion } from './recognition';
import { fileHits, fileText, residuals } from './output';
import {
  SEP,
  categoryName,
  categoryShort,
  documentCount,
  modeName,
  plural,
  quote,
  roleName,
  roles,
  type Settings,
  type Category,
  type Doc,
  type Entity,
  type Mode,
  type Project,
  type Role,
  type Term,
  type Translate,
} from './types';
interface Props {
  settings: Settings;
  setSettings: (s: Settings) => void;
  openSaved: () => void;
  starting: boolean;
  startFailed: boolean;
  projects: Project[];
  t: Translate;
  open: (p: Project, d?: Doc) => void;
  pin: (p: Project) => void;
  create: () => void;
  quick: () => void;
  exampleOnly: boolean;
  /** Optional: vor der Erkennung wählen, welche Kategorien geschwärzt werden. */
  quickWithCategories: () => void;
  recent: { pid: string; did: string }[];
  office: Term[];
}
export function Dashboard({ settings, setSettings, openSaved, starting, startFailed, projects, t, open, pin, create, quick, quickWithCategories, recent, office, exampleOnly }: Props) {
  const [filter, choose] = useState(false),
    [list, setList] = useState(false);
  const folders = projects.filter((p) => !p.single),
    singles = projects.filter((p) => p.single);
  const example = folders.find((p) => p.id === 'laerche');
  const sample = !desktop && example?.docs.find((d) => d.sample === 'antrag' && d.attached);
  const rows = filter ? folders.filter((p) => p.pinned) : folders;
  const documents = recent.flatMap((r) => {
    const project = projects.find((p) => p.id === r.pid),
      doc = project?.docs.find((d) => d.id === r.did);
    return project && doc ? [{ project, doc }] : [];
  });
  return (
    <>
      <div className="page-intro">
        <div>
          <h1>{t('Arbeitsbereich', 'Spazio di lavoro', 'Workspace')}</h1>
          <p>{t('Dokumente lokal schwärzen oder für KI pseudonymisieren.',
            'Oscura i documenti in locale o pseudonimizzali per l’IA.',
            'Redact documents locally or pseudonymise them for AI.')}</p>
        </div>
        <div className="workspace-actions">
        {desktop && <button className="secondary" disabled={starting} onClick={openSaved}>
          <FolderOpen />{t('Mappe öffnen', 'Apri fascicolo', 'Open folder')}
        </button>}
        <button className="secondary new-folder" onClick={create}>
          <FolderPlus />{t('Neue Projektmappe', 'Nuovo fascicolo', 'New project folder')}
        </button>
        </div>
      </div>
      <div className={'start-grid' + (desktop ? ' desktop-start' : sample ? '' : ' solo') + (exampleOnly ? ' demo-mode' : '')}>
        <div className="start-card drop">
          <button className="start-main" disabled={desktop && starting} onClick={quick}>
            <span className="start-icon"><FileUp /></span>
            <span>
              <b>{t('Dokument öffnen', 'Apri documento', 'Open document')}</b>
              <small>
                {exampleOnly
                  ? t('Für eigene PDF- und Word-Dateien den lokalen Starter öffnen.',
                      'Per i tuoi PDF e Word avvia il programma locale.',
                      'Start the local app to open your PDF and Word files.')
                  : t('PDF oder Word hier ablegen oder auswählen.',
                      'Trascina qui un PDF o Word oppure sceglilo.',
                      'Drop a PDF or Word file here or choose a file.')}
              </small>
            </span>
            <span className="start-cta">{desktop && starting
              ? startFailed ? t('Start fehlgeschlagen', 'Avvio fallito', 'Startup failed')
                : t('Modelle werden geladen …', 'Caricamento modelli …', 'Loading models …')
              : exampleOnly
              ? t('So starten Sie lokal', 'Come avviare in locale', 'How to start locally')
              : t('Datei auswählen', 'Scegli file', 'Choose file')}</span>
          </button>
          {!exampleOnly && <button disabled={desktop && starting} className="link-button start-option" onClick={quickWithCategories}>
            <SlidersHorizontal />{t('Kategorien wählen', 'Scegli categorie', 'Choose categories')}
          </button>}
        </div>
        {desktop && <section className="desktop-profiles">
          <h2>{t('Erkennungsprofil', 'Profilo di riconoscimento', 'Detection profile')}</h2>
          <p>{t('Für neue Dokumente und Mappen dieser Sitzung', 'Per nuovi documenti e fascicoli di questa sessione', 'For new documents and folders in this session')}</p>
          <ProfilePicker settings={settings} set={setSettings} t={t} />
        </section>}
        {process.env.PSEUDODOC_DESKTOP !== '1' && example && sample && <button className="sample-entry" onClick={() => open(example, sample)}>
          <span className="sample-copy">
            <small>{t('Fiktive Beispielakte', 'Fascicolo di esempio', 'Fictional sample case')}</small>
            <b>{t('Antrag bearbeiten', 'Modifica il ricorso', 'Edit a petition')}</b>
            <span>{t('Namen ersetzen, Text schwärzen und das Ergebnis vergleichen.',
              'Sostituisci i nomi, oscura il testo e confronta il risultato.',
              'Replace names, redact text and compare the result.')}</span>
            <strong>{t('Im Editor öffnen', 'Apri nell’editor', 'Open in editor')}<ArrowUpRight /></strong>
          </span>
          <span className="sample-art" aria-hidden="true">
            <i className="art-page">
              <i className="art-emblem" /><i className="art-line" /><i className="art-line" />
              <i className="art-mask" /><i className="art-line" /><i className="art-mark">Alva Fichtenau</i>
              <i className="art-line" /><i className="art-mask" /><i className="art-line" />
            </i>
            <MousePointer2 />
            <i className="art-label">[{t('Person A', 'Persona A', 'Person A')}]</i>
          </span>
        </button>}
      </div>
      {desktop && !projects.length && <div className="local-hint">
        <b>{t('Nur für Testdokumente', 'Solo documenti di prova', 'Test documents only')}</b>
        <span>{t('Die Erkennung kann Stellen übersehen. Dokumente bleiben bis zum Schließen im Arbeitsspeicher.',
          'Il riconoscimento può tralasciare alcuni dati. I documenti restano in memoria fino alla chiusura.',
          'Detection may miss details. Documents stay in memory until you close the app.')}</span>
      </div>}
      {(!desktop || !!folders.length) && <>
      <div className="section-title folder-toolbar">
        <div className="tabs">
          <button className={!filter ? 'active' : ''} onClick={() => choose(false)}>
            {t('Projektmappen', 'Fascicoli', 'Project folders')}
            <span className="count">{folders.length}</span>
          </button>
          <button className={filter ? 'active' : ''} onClick={() => choose(true)}>
            <Star />
            {t('Angeheftet', 'Preferiti', 'Pinned')}
          </button>
        </div>
        <div className="seg small">
          <button
            aria-label={t('Kachelansicht', 'Vista griglia', 'Grid view')}
            className={!list ? 'active' : ''}
            onClick={() => setList(false)}
          >
            <LayoutGrid />
          </button>
          <button
            aria-label={t('Listenansicht', 'Vista elenco', 'List view')}
            className={list ? 'active' : ''}
            onClick={() => setList(true)}
          >
            <List />
          </button>
        </div>
      </div>
      <div className={'project-grid ' + (list ? 'as-list' : '')}>
        {rows.map((p) => (
          <ProjectCard key={p.id} p={p} t={t} open={() => open(p)} pin={() => pin(p)} />
        ))}
      </div>
      {!rows.length && (
        <p className="empty">
          {t('Noch keine angehefteten Mappen.', 'Nessun fascicolo preferito.', 'No pinned folders yet.')}
        </p>
      )}
      </>}
      {(!desktop || documents.some(({ project }) => !project.single)) && <>
      <div className="section-title recent-head">
        <h2>{t('Zuletzt geöffnet', 'Aperti di recente', 'Recently opened')}</h2>
        <Clock3 size={16} />
      </div>
      <DocumentTable items={documents.filter(({ project }) => !project.single)} t={t} open={open} office={office} />

      </>}
      {!!singles.length && (
        <>
          <div className="section-title recent-head">
            <h2>{t('Einzeldokumente', 'Documenti singoli', 'Single documents')}</h2>
          </div>
          <DocumentTable
            items={singles.flatMap((project) => project.docs.map((doc) => ({ project, doc })))}
            t={t}
            open={open}
            office={office}
          />
        </>
      )}
    </>
  );
}
function TipCard({ s, t, act }: { s: Suggestion; t: Translate; act: (yes: boolean, target?: Entity) => void }) {
  return s.kind === 'merge' ? (
    <div className="tip">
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
          <button className="secondary" onClick={() => act(true)}>
            {t('Zusammenführen', 'Unisci', 'Merge')}
          </button>
          <button className="link-button" onClick={() => act(false)}>
            {t('Verschiedene Parteien', 'Parti diverse', 'Different parties')}
          </button>
        </div>
      </div>
    </div>
  ) : (
    <div className="tip">
      <Search />
      <div>
        <b>
          {quote(s.surname, t)} {s.count}× {t('ohne Vornamen', 'senza nome di battesimo', 'without first name')}
        </b>
        <small>
          {s.candidates.length > 1
            ? t(
                'Mehrere Personen tragen diesen Nachnamen. Bitte zuordnen.',
                'Più persone hanno questo cognome. Assegna la persona.',
                'Several people share this surname. Please assign.',
              )
            : t('Zu dieser Person zuordnen?', 'Assegnare a questa persona?', 'Assign to this person?')}
        </small>
        <div className="tip-actions">
          {s.candidates.map((c) => (
            <button className="secondary" key={c.id} onClick={() => act(true, c)}>
              {c.names[0]}
            </button>
          ))}
          <button className="link-button" onClick={() => act(false)}>
            {t('Ignorieren', 'Ignora', 'Ignore')}
          </button>
        </div>
      </div>
    </div>
  );
}
export function ProjectView({
  p,
  t,
  office,
  open,
  add,
  save,
  pin,
  edit,
  restore,
  exportAll,
  change,
  rename,
  remove,
  initialTab = 'docs',
}: {
  p: Project;
  t: Translate;
  office: Term[];
  open: (p: Project, d: Doc) => void;
  add: () => void;
  save: () => void;
  pin: () => void;
  edit: (e: Entity) => void;
  restore: () => void;
  exportAll: (docs: Doc[]) => void;
  change: (fn: (p: Project) => Project) => void;
  rename: (name: string) => void;
  remove: (d: Doc) => void;
  initialTab?: 'docs' | 'parties';
}) {
  const [naming, setNaming] = useState(false);
  const [tab, setTab] = useState<'docs' | 'parties'>(initialTab),
    [q, search] = useState('');
  const states = useMemo(() => p.docs.map((d) => ({ d, s: docState(d, p) })), [p]);
  // Paket 6: offene Punkte je Dokument in der Arbeitsliste (Restwerte der Dateiausgabe).
  const notes = useMemo(() => {
    const m: Record<string, string> = {};
    for (const d of p.docs) {
      try {
        const out = fileHits(d, hitsFor(d, p, office), p),
          n = residuals(fileText(d, out), out, p).leaks.reduce((k, r) => k + r.count, 0);
        if (n) m[d.id] = plural(n, t, ['Restwert', 'Restwerte'], ['valore residuo', 'valori residui'], ['residual value', 'residual values']);
      } catch {
        // Nicht auswertbare Dokumente zeigen ihren Status ohne Zusatz.
      }
    }
    return m;
  }, [p, office, t]);
  const ready = states.filter((x) => x.s === 'ready').map((x) => x.d);
  const count = (s: string) => states.filter((x) => x.s === s).length;
  const tips = useMemo(() => suggestions(p, office), [p, office]);
  const usage = useMemo(() => {
    const m = new Map<string, { n: number; docs: Set<string> }>();
    for (const d of p.docs)
      for (const h of hitsFor(d, p, office)) {
        const u = m.get(h.entity.id) ?? { n: 0, docs: new Set<string>() };
        u.n++;
        u.docs.add(d.id);
        m.set(h.entity.id, u);
      }
    return m;
  }, [p, office]);
  const languages = [...new Set(p.docs.map((d) => d.language))].filter((l) => l === 'DE' || l === 'IT');
  const parties = p.entities.filter(
    (e) =>
      usage.has(e.id) &&
      // Gesucht wird in den angezeigten Platzhaltern und Schreibweisen, nicht in internen Kennungen.
      (!q || [...(['DE', 'IT', 'EN'] as const).map((l) => placeholder(e, p, l)), ...e.names].join(' ').toLowerCase().includes(q.toLowerCase())),
  );
  const sections: [string, Category[]][] = [
    [t('Personen', 'Persone', 'People'), ['person']],
    [t('Organisationen', 'Organizzazioni', 'Organisations'), ['org']],
    [t('Weitere Angaben', 'Altri dati', 'Other details'), ['place', 'contact', 'id', 'tax', 'bank', 'date', 'amount', 'other']],
  ];
  const patch = (id: string, v: Partial<Entity>) =>
    change((pr) => ({ ...pr, entities: pr.entities.map((e) => (e.id === id ? { ...e, ...v, managed: true } : e)) }));
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">
            <FolderOpen />
            {p.ref || t('Projektmappe', 'Fascicolo', 'Project folder')}
            <button
              className={'icon-btn tiny ' + (p.pinned ? 'is-pinned' : '')}
              onClick={pin}
              aria-label={t('Anheften umschalten', 'Cambia preferito', 'Toggle pin')}
            >
              <Star />
            </button>
          </div>
          {naming ? (
            <input
              className="title-input"
              autoFocus
              defaultValue={p.name}
              maxLength={100}
              aria-label={t('Name der Mappe', 'Nome del fascicolo', 'Folder name')}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== p.name) rename(v);
                setNaming(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') setNaming(false);
              }}
            />
          ) : (
            <h1 className="editable-title">
              {p.name}
              <button
                className="icon-btn"
                aria-label={t('Mappe umbenennen', 'Rinomina fascicolo', 'Rename folder')}
                onClick={() => setNaming(true)}
              >
                <Pencil />
              </button>
            </h1>
          )}
          <p>

            {documentCount(p.docs.length, t)}
            {SEP}
            {plural(usage.size, t, ['Partei oder Angabe', 'Parteien und Angaben'], ['parte o dato', 'parti e dati'], ['party or detail', 'parties and details'])}
          </p>
        </div>
        <div className="button-row">
          <button className="secondary" onClick={restore}>
            <Undo2 />
            {t('KI-Antwort zurückführen', 'Reinserisci risposta IA', 'Restore AI answer')}
          </button>
          {p.unsaved && (
            <span className="unsaved" role="status">
              {t('Nicht gesichert', 'Non salvato', 'Not saved')}
            </span>
          )}
          <button className="secondary" onClick={save}>
            <ArrowDownToLine />
            {t('Mappe sichern', 'Salva fascicolo', 'Save folder')}
          </button>
          <button className="primary" onClick={add}>
            <FilePlus2 />
            {t('Dokumente hinzufügen', 'Aggiungi documenti', 'Add documents')}
          </button>
        </div>
      </div>
      <div className="tabs project-tabs">
        <button onClick={() => setTab('docs')} className={tab === 'docs' ? 'active' : ''}>
          <Folder />
          {t('Dokumente', 'Documenti', 'Documents')}
          <span className="count">{p.docs.length}</span>
        </button>
        <button onClick={() => setTab('parties')} className={tab === 'parties' ? 'active' : ''}>
          <Users />
          {t('Parteien', 'Parti', 'Parties')}
          <span className="count">{usage.size}</span>
          {!!tips.length && <span className="count attention">{tips.length}</span>}
        </button>
      </div>
      {tab === 'docs' ? (
        <>
          <div className="worklist-bar">
            <span className="status ready">
              <i />
              {count('ready')} {t('exportbereit', 'pronti', 'ready')}
            </span>
            <span className="status done">
              <i />
              {count('exported')} {t('exportiert', 'esportati', 'exported')}
            </span>
            {count('blocked') > 0 && (
              <span className="status blocked">
                <i />
                {count('blocked')} {t('gesperrt', 'bloccati', 'blocked')}
              </span>
            )}
            {count('relink') > 0 && (
              <span className="status">
                <i />
                {count('relink')} {t('Datei zuordnen', 'da ricollegare', 'relink')}
              </span>
            )}
            <button className="secondary" disabled={!ready.length} onClick={() => exportAll(ready)}>
              <Share2 />
              {t('Alle exportbereiten weitergeben', 'Condividi tutti i pronti', 'Share all ready')} ({ready.length})
            </button>
          </div>
          <DocumentTable t={t} items={p.docs.map((doc) => ({ project: p, doc }))} open={open} office={office} folder notes={notes} remove={remove} />
          <p className="muted small drop-hint">
            <Plus size={13} />
            {t(
              'PDF, Word, ganze Ordner oder ZIP-Archive in dieses Fenster ziehen.',
              'Trascina qui PDF, Word, cartelle o archivi ZIP.',
              'Drag PDFs, Word files, folders or ZIP archives into this window.',
            )}
          </p>
        </>
      ) : (
        <>
          <p className="muted parties-intro">
            {t(
              'Jede Partei erhält je Sprache einen Platzhalter, der in allen Dokumenten dieser Mappe gilt. Wird eine Partei getrennt, erhält sie einen neuen. Prüfen Sie Vorschläge, bevor Sie zusammenführen.',
              'Ogni parte riceve per lingua un segnaposto valido in tutti i documenti del fascicolo. Se una parte viene divisa, ne riceve uno nuovo. Verifica i suggerimenti prima di unire.',
              'Each party gets one placeholder per language, used in every document of this folder. If a party is split, it gets a new one. Review suggestions before merging.',
            )}
          </p>
          {!!tips.length && (
            <div className="tips wide">
              {tips.map((s) => (
                <TipCard
                  key={s.key}
                  s={s}
                  t={t}
                  act={(yes, target) => change((pr) => resolveSuggestion(pr, s, yes, target, office))}
                />
              ))}
            </div>
          )}
          <input
            className="filter-field"
            aria-label={t('Parteien suchen', 'Cerca parti', 'Search parties')}
            placeholder={t('Name oder Platzhalter suchen …', 'Cerca nome o segnaposto …', 'Find a name or placeholder …')}
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {sections.map(([title, cats]) => {
            const rows = parties.filter((e) => cats.includes(e.category));
            if (!rows.length) return null;
            return (
              <section className="party-section" key={title}>
                <h3>
                  {title} <span className="count">{rows.length}</span>
                </h3>
                <div className="party-table">
                  {rows.map((e) => {
                    const u = usage.get(e.id)!;
                    return (
                      <div className="party-row" key={e.id}>
                        <i className={'entity-dot ' + e.category} />
                        <div className="party-names">
                          <b>{e.names[0]}</b>
                          {e.names.length > 1 && (
                            <small>
                              {t('Varianten', 'Varianti', 'Variants')}: {e.names.slice(1).join(SEP)}
                            </small>
                          )}
                          <small>
                            {cats.length > 1 ? categoryName(e.category, t) + SEP : ''}
                            {u.n}× {t('in', 'in', 'in')} {plural(u.docs.size, t, ['Dokument', 'Dokumenten'], ['documento', 'documenti'], ['document', 'documents'])}
                          </small>
                        </div>
                        <div className="party-labels">
                          {(languages.length ? languages : ['DE']).map((l) => (
                            <code key={l} title={l}>
                              [{placeholder(e, p, l)}]
                            </code>
                          ))}
                        </div>
                        {e.category === 'person' || e.category === 'org' ? (
                          <select
                            aria-label={t('Rolle', 'Ruolo', 'Role')}
                            value={e.role ?? ''}
                            onChange={(ev) => patch(e.id, { role: (ev.target.value || undefined) as Role | undefined })}
                          >
                            <option value="">{t('Ohne Rolle', 'Senza ruolo', 'No role')}</option>
                            {roles.map((r) => (
                              <option key={r} value={r}>
                                {roleName(r, t('DE', 'IT', 'EN'))}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span />
                        )}
                        <select
                          aria-label={t('Vorgabe', 'Predefinito', 'Default')}
                          value={e.mode}
                          onChange={(ev) => patch(e.id, { mode: ev.target.value as Mode })}
                        >
                          {(['alias', 'redact', 'keep'] as Mode[]).map((m) => (
                            <option key={m} value={m}>
                              {modeName(m, t)}
                            </option>
                          ))}
                        </select>
                        <button
                          className="icon-btn"
                          aria-label={t('Bearbeiten', 'Modifica', 'Edit') + ' ' + e.names[0]}
                          onClick={() => edit(e)}
                        >
                          <Pencil />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {!parties.length && (
            <p className="empty">{t('Keine Parteien gefunden.', 'Nessuna parte trovata.', 'No parties found.')}</p>
          )}
          <p className="muted small">
            {categoryShort('person', t)}
            {SEP}
            {categoryShort('org', t)}: {t(
              'Platzhalter nach Rolle oder Nummer. Der Stil wird unter Erkennung festgelegt und gilt für neu angelegte Mappen.',
              'segnaposto per ruolo o numero. Lo stile si imposta in Riconoscimento e vale per i nuovi fascicoli.',
              'placeholders by role or number. The style is set under Recognition and applies to new folders.',
            )}
          </p>
        </>
      )}
    </>
  );
}

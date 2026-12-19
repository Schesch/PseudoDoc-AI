import { useState } from 'react';
import { BookOpen, Building2, Cpu, Download, FileUp, Folder, Gauge, Plus, Search, Tag, Trash2, Users } from 'lucide-react';
import {
  SEP,
  categories,
  categoryName,
  defaultModes,
  modeName,
  modelName,
  normalize,
  roleName,
  uuid,
  type Category,
  type Mode,
  type Project,
  type Settings,
  type Term,
  type Translate,
} from './types';
const modes: Mode[] = ['alias', 'redact', 'keep'];
export function readCsv(text: string): Term[] {
  const rows: Term[] = [];
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (lines.length > 1001 || !lines.length) throw Error('csv');
  const sep = lines[0]!.includes(';') ? ';' : ',';
  for (const [i, line] of lines.entries()) {
    const fields: string[] = [];
    let quoted = false,
      cur = '';
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === '"') {
        if (quoted && line[j + 1] === '"') {
          cur += '"';
          j++;
        } else quoted = !quoted;
      } else if (c === sep && !quoted) {
        fields.push(cur.trim());
        cur = '';
      } else cur += c;
    }
    fields.push(cur.trim());
    if (quoted || fields.length > 3) throw Error('csv');
    const [name, cat = 'other', mode] = fields;
    if (i === 0 && /^(name|begriff|term|termine)$/i.test(name!)) continue;
    if (!name || name.length > 100 || !categories.includes(cat as Category) || (mode && !modes.includes(mode as Mode)))
      throw Error('csv');
    rows.push({ id: uuid(), name, category: cat as Category, ...(mode ? { mode: mode as Mode } : {}) });
  }
  if (!rows.length) throw Error('csv');
  return rows;
}
export const toCsv = (terms: Term[]) =>
  '﻿name;category;mode\n' +
  terms.map((x) => ['"' + x.name.replace(/"/g, '""') + '"', x.category, x.mode ?? ''].join(';')).join('\n');
const treatment = (m: Mode | undefined, t: Translate) =>
  m === 'keep' ? t('Nie verändern', 'Mai modificare', 'Never change') : m ? modeName(m, t) : t('Vorgabe', 'Predefinito', 'Default');
export function Library({
  projects,
  office,
  t,
  scope,
  setScope,
  setTerms,
  importLib,
  exportLib,
}: {
  projects: Project[];
  office: Term[];
  t: Translate;
  scope: string;
  setScope: (s: string) => void;
  setTerms: (scope: string, terms: Term[]) => void;
  importLib: (scope: string) => void;
  exportLib: (scope: string, format: 'vault' | 'csv') => void;
}) {
  const [name, setName] = useState(''),
    [cat, setCat] = useState<Category>('person'),
    [mode, setMode] = useState<Mode>('alias'),
    [q, setQ] = useState(''),
    [problem, setProblem] = useState('');
  const folders = projects.filter((p) => !p.single);
  const project = folders.find((p) => p.id === scope);
  const terms = scope === 'office' ? office : (project?.terms ?? []);
  const rows = terms.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  function add() {
    const value = name.trim();
    if (!value) return;
    if (value.length > 100 || terms.some((x) => normalize(x.name) === normalize(value) && x.category === cat)) {
      setProblem(t('Begriff bereits vorhanden oder zu lang.', 'Termine già presente o troppo lungo.', 'Term exists or is too long.'));
      return;
    }
    setProblem('');
    setTerms(scope, [...terms, { id: uuid(), name: value, category: cat, mode }]);
    setName('');
  }
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">
            <BookOpen />
            {t('Eigene Begriffe', 'Termini propri', 'Own terms')}
          </div>
          <h1>{t('Bibliotheken', 'Biblioteche', 'Libraries')}</h1>
          <p>
            {t(
              'Namen und Begriffe, die PseudoDoc immer erkennen oder nie verändern soll.',
              'Nomi e termini che PseudoDoc deve sempre riconoscere o non modificare mai.',
              'Names and terms PseudoDoc should always recognise or never change.',
            )}
          </p>
        </div>
        <div className="button-row">
          <button className="secondary" onClick={() => importLib(scope)}>
            <FileUp />
            {t('Importieren', 'Importa', 'Import')}
          </button>
          <button className="secondary" disabled={!terms.length} onClick={() => exportLib(scope, 'csv')}>
            <Download />
            CSV
          </button>
          <button className="primary" disabled={!terms.length} onClick={() => exportLib(scope, 'vault')}>
            <Users />
            {t('Für Kolleginnen exportieren', 'Esporta per i colleghi', 'Export for colleagues')}
          </button>
        </div>
      </div>
      <div className="scope-switch">
        <button className={scope === 'office' ? 'active' : ''} onClick={() => setScope('office')}>
          <Building2 />
          <span>
            <b>{t('Kanzlei', 'Studio', 'Firm')}</b>
            <small>{t('Gilt für alle Mappen und Einzeldokumente', 'Vale per tutti i fascicoli', 'Applies everywhere')}</small>
          </span>
          <span className="count">{office.length}</span>
        </button>
        <label className={scope !== 'office' ? 'active' : ''}>
          <Folder />
          <span>
            <b>{t('Projektmappe', 'Fascicolo', 'Project folder')}</b>
            <select
              value={project?.id ?? ''}
              onChange={(e) => setScope(e.target.value)}
              onFocus={() => scope === 'office' && folders[0] && setScope(folders[0].id)}
              aria-label={t('Projektmappe wählen', 'Scegli fascicolo', 'Choose folder')}
            >
              {scope === 'office' && <option value="">{t('Mappe wählen …', 'Scegli …', 'Choose …')}</option>}
              {folders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.terms.length})
                </option>
              ))}
            </select>
          </span>
        </label>
      </div>
      <form
        className="term-form"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          aria-label={t('Begriff oder Name', 'Termine o nome', 'Term or name')}
          placeholder={t('Begriff oder Name …', 'Termine o nome …', 'Term or name …')}
        />
        <select value={cat} onChange={(e) => setCat(e.target.value as Category)} aria-label={t('Kategorie', 'Categoria', 'Category')}>
          {categories.map((c) => (
            <option key={c} value={c}>
              {categoryName(c, t)}
            </option>
          ))}
        </select>
        <select value={mode} onChange={(e) => setMode(e.target.value as Mode)} aria-label={t('Behandlung', 'Trattamento', 'Treatment')}>
          {modes.map((m) => (
            <option key={m} value={m}>
              {treatment(m, t)}
            </option>
          ))}
        </select>
        <button className="primary" disabled={!name.trim()}>
          <Plus />
          {t('Hinzufügen', 'Aggiungi', 'Add')}
        </button>
      </form>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <div className="lib-table">
        <div className="lib-row head">
          <span>{t('Begriff', 'Termine', 'Term')}</span>
          <span>{t('Kategorie', 'Categoria', 'Category')}</span>
          <span>{t('Behandlung', 'Trattamento', 'Treatment')}</span>
          <span className="search-box small">
            <Search />
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Suchen', 'Cerca', 'Search')} placeholder={t('Suchen', 'Cerca', 'Search')} />
          </span>
        </div>
        {rows.map((x) => (
          <div className="lib-row" key={x.id}>
            <span>
              <i className={'entity-dot ' + x.category} />
              <b>{x.name}</b>
            </span>
            <span>{categoryName(x.category, t)}</span>
            <select
              value={x.mode ?? ''}
              aria-label={t('Behandlung', 'Trattamento', 'Treatment') + ' ' + x.name}
              onChange={(e) =>
                setTerms(
                  scope,
                  terms.map((y) => (y.id === x.id ? { ...y, mode: (e.target.value || undefined) as Mode | undefined } : y)),
                )
              }
            >
              <option value="">{treatment(undefined, t)}</option>
              {modes.map((m) => (
                <option key={m} value={m}>
                  {treatment(m, t)}
                </option>
              ))}
            </select>
            <button
              className="icon-btn"
              aria-label={t('Entfernen', 'Rimuovi', 'Remove') + ' ' + x.name}
              onClick={() => setTerms(scope, terms.filter((y) => y.id !== x.id))}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        {!rows.length && (
          <div className="empty">
            <Tag />
            {scope === 'office'
              ? t(
                  'Noch keine Kanzleibegriffe. Typisch sind der eigene Kanzleiname (Nie verändern) oder Namen wiederkehrender Mandanten.',
                  'Nessun termine dello studio. Tipici: il nome dello studio (Mai modificare) o clienti ricorrenti.',
                  'No firm terms yet. Typical: your firm name (Never change) or recurring clients.',
                )
              : t('Noch keine Begriffe in dieser Mappe.', 'Nessun termine in questo fascicolo.', 'No terms in this folder yet.')}
          </div>
        )}
      </div>
      <div className="share-card">
        <Users />
        <div>
          <b>{t('In der Kanzlei teilen', 'Condividere nello studio', 'Share within the firm')}</b>
          <p className="muted small">
            {t(
              '„Für Kolleginnen exportieren“ erstellt eine passwortgeschützte Datei (.pdlibrary). Kolleginnen und Kollegen wählen in ihrer PseudoDoc-Installation „Importieren“ und geben das Passwort ein. Vorhandene Einträge bleiben erhalten, doppelte werden übersprungen.',
              '«Esporta per i colleghi» crea un file protetto da password (.pdlibrary). I colleghi scelgono «Importa» e inseriscono la password. Le voci esistenti restano, i doppioni vengono saltati.',
              '“Export for colleagues” creates a password-protected file (.pdlibrary). Colleagues choose “Import” and enter the password. Existing entries stay; duplicates are skipped.',
            )}
          </p>
        </div>
      </div>
    </>
  );
}
export function ProfilePicker({
  settings,
  t,
  set,
}: {
  settings: Settings;
  t: Translate;
  set: (s: Settings) => void;
}) {
  const presets = [
    { name: t('Kanzlei', 'Studio', 'Office'), defaults: defaultModes, hint: t(
      'Namen als Pseudonyme, Beträge sichtbar. Übrige Kategorien schwärzen.',
      'Nomi pseudonimizzati, importi visibili. Oscura le altre categorie.',
      'Pseudonymise names, keep amounts visible and redact other categories.') },
    { name: t('Alles schwärzen', 'Oscura tutto', 'Redact all'), defaults: Object.fromEntries(
      categories.map((c) => [c, 'redact'])) as Settings['defaults'], hint: t(
      'Alle erkannten Kategorien für die Schwärzung auswählen.',
      'Seleziona tutte le categorie rilevate per l’oscuramento.',
      'Select every detected category for redaction.') },
    { name: t('Für KI', 'Per l’IA', 'For AI'), defaults: Object.fromEntries(
      categories.map((c) => [c, 'alias'])) as Settings['defaults'], hint: t(
      'Auch Beträge und Datumsangaben durch Platzhalter ersetzen.',
      'Sostituisci anche importi e date con segnaposto.',
      'Replace amounts and dates with placeholders too.') },
  ];
  return (
        <div className="presets">
          {presets.map(({ name, defaults, hint }) => {
            const active = categories.every((c) => settings.defaults[c] === defaults[c]);
            return <button key={name} className={'choice' + (active ? ' active' : '')} aria-pressed={active}
              onClick={() => set({ ...settings, defaults: { ...defaults } })}>
              <b>{name}</b>
              <small>{hint}</small>
            </button>;
          })}
        </div>
  );
}
export function Recognition({
  settings,
  t,
  set,
}: {
  settings: Settings;
  t: Translate;
  set: (s: Settings) => void;
}) {
  const lang = t('DE', 'IT', 'EN');
  const rules = [
    'IBAN',
    'Codice fiscale',
    'P.IVA',
    t('Steuernummer', '', 'Tax ID'),
    'E-Mail',
    t('Telefon', 'Telefono', 'Phone'),
    t('Datum', 'Data', 'Date'),
    t('Betrag', 'Importo', 'Amount'),
  ].filter(Boolean);
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">
            <Gauge />
            {t('Einstellungen', 'Impostazioni', 'Settings')}
          </div>
          <h1>{t('Erkennung', 'Riconoscimento', 'Recognition')}</h1>
          <p>
            {t(
              'Wählen Sie ein Profil für neue Mappen und Einzeldokumente in dieser Sitzung. Sie können jede Kategorie anpassen.',
              'Scegli un profilo per nuovi fascicoli e documenti in questa sessione. Puoi regolare ogni categoria.',
              'Choose a profile for new folders and single documents in this session. You can adjust each category.',
            )}
          </p>
        </div>
      </div>
      <section className="settings-card">
        <h3>{t('Vorbelegung je Kategorie', 'Impostazione per categoria', 'Default per category')}</h3>
        <p className="muted small">
          {t(
            'Entscheidungen im Dokument haben Vorrang vor dieser Vorbelegung.',
            'Le scelte nel documento prevalgono su questa impostazione.',
            'Decisions in a document take precedence over this default.',
          )}
        </p>
        <ProfilePicker settings={settings} set={set} t={t} />
        <div className="defaults-table">
          {categories.map((c) => (
            <div className="defaults-row" key={c}>
              <span>
                <i className={'entity-dot ' + c} />
                {categoryName(c, t)}
              </span>
              <div className="seg" role="radiogroup" aria-label={categoryName(c, t)}>
                {modes.map((m) => (
                  <button
                    key={m}
                    role="radio"
                    className={settings.defaults[c] === m ? 'active' : ''}
                    aria-checked={settings.defaults[c] === m}
                    onClick={() => set({ ...settings, defaults: { ...settings.defaults, [c]: m } })}
                  >
                    {modeName(m, t)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="settings-card">
        <h3>
          {t(
            'Platzhalter für Personen und Organisationen',
            'Segnaposto per persone e organizzazioni',
            'Placeholders for people and organisations',
          )}
        </h3>
        <div className="choice-grid">
          <button
            className={'choice ' + (settings.labelStyle === 'role' ? 'active' : '')}
            aria-pressed={settings.labelStyle === 'role'}
            onClick={() => set({ ...settings, labelStyle: 'role' })}
          >
            <b>{t('Nach Rolle', 'Per ruolo', 'By role')}</b>
            <small>
              <code>[{roleName('client', 'DE')} A]</code> <code>[{roleName('client', 'IT')} A]</code>{' '}
              <code>[{roleName('opponent', lang)} A]</code>
            </small>
            <small>
              {t(
                'Die KI versteht, wer welche Rolle hat. Sprache folgt dem Dokument.',
                'L’IA capisce chi ha quale ruolo. La lingua segue il documento.',
                'The AI understands who plays which role. Language follows the document.',
              )}
            </small>
          </button>
          <button
            className={'choice ' + (settings.labelStyle === 'number' ? 'active' : '')}
            aria-pressed={settings.labelStyle === 'number'}
            onClick={() => set({ ...settings, labelStyle: 'number' })}
          >
            <b>{t('Nummeriert', 'Numerati', 'Numbered')}</b>
            <small>
              <code>[{t('Person 01', 'Persona 01', 'Person 01')}]</code> <code>[{t('Firma 02', 'Società 02', 'Company 02')}]</code>
            </small>
            <small>{t('Neutral, ohne Hinweis auf die Rolle.', 'Neutri, senza indicazione del ruolo.', 'Neutral, without hinting at roles.')}</small>
          </button>
        </div>
      </section>
      <details className="settings-card tech">
        <summary>
          <Cpu size={16} /> {t('Technische Details', 'Dettagli tecnici', 'Technical details')}
        </summary>
        <div className="tech-body">
          <h4>{t('Sprachmodelle', 'Modelli linguistici', 'Language models')}</h4>
          <div className="seg" role="radiogroup" aria-label={t('Sprachmodelle', 'Modelli linguistici', 'Language models')}>
            {[false, true].map((on) => (
              <button
                key={String(on)}
                role="radio"
                aria-checked={settings.thorough === on}
                className={settings.thorough === on ? 'active' : ''}
                onClick={() => set({ ...settings, thorough: on })}
              >
                {on ? t('Gründlich', 'Approfondito', 'Thorough') : t('Schnell', 'Rapido', 'Fast')}
              </button>
            ))}
          </div>
          <p className="muted small">
            {settings.thorough
              ? t(
                  'Zwei Sprachmodelle prüfen unabhängig voneinander, ihre Treffer werden zusammengeführt. Dauert etwa doppelt so lange.',
                  'Due modelli linguistici analizzano in modo indipendente; i risultati vengono uniti. Richiede circa il doppio del tempo.',
                  'Two language models analyse independently; results are combined. Takes about twice as long.',
                )
              : t(
                  'Ein Sprachmodell plus Regeln und Bibliotheken.',
                  'Un modello linguistico più regole e biblioteche.',
                  'One language model plus rules and libraries.',
                )}
          </p>
          <ul>
            <li>
              {modelName('gliner')}
              {SEP}580 MB{SEP}ONNX{SEP}CPU
            </li>
            <li>
              {modelName('bards')}
              {SEP}343 MB{SEP}ONNX{SEP}CPU
              {!settings.thorough && SEP + t('nur bei „Gründlich“', 'solo con «Approfondito»', 'only when “Thorough”')}
            </li>
            <li>
              {t('Regeln', 'Regole', 'Rules')}
              {SEP}
              {rules.join(SEP)}
            </li>
          </ul>
          <p className="muted small">
            {t(
              'Alle Modelle laufen auf diesem Gerät. Dokumente werden nicht übertragen.',
              'Tutti i modelli girano su questo dispositivo. I documenti non vengono trasmessi.',
              'All models run on this device. Documents are never transmitted.',
            )}
          </p>
        </div>
      </details>
    </>
  );
}

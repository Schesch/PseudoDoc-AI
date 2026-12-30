import { desktop } from './desktop';
export type Locale = 'de' | 'it' | 'en';
export type Translate = (de: string, it: string, en: string) => string;
export type Model = 'gliner' | 'bards';
export type Mode = 'alias' | 'redact' | 'keep';
export type Category =
  | 'person'
  | 'org'
  | 'place'
  | 'contact'
  | 'id'
  | 'tax'
  | 'bank'
  | 'date'
  | 'amount'
  | 'other';
export const categories: Category[] = [
  'person',
  'org',
  'place',
  'contact',
  'id',
  'tax',
  'bank',
  'date',
  'amount',
  'other',
];
export type Pack = 'south' | 'italy' | 'north';
export type Source = Model | 'library' | 'region' | 'rule' | 'manual' | 'project' | 'area';
export type LabelStyle = 'role' | 'number';
export type Role =
  | 'client'
  | 'applicant'
  | 'opponent'
  | 'company'
  | 'witness'
  | 'representative'
  | 'third'
  | 'plaintiff'
  | 'defendant'
  | 'taxpayer'
  | 'employer'
  | 'employee';
export type Lang = 'DE' | 'IT' | 'EN';
/** Ein je vergebener Platzhalter. Einträge werden nie gelöscht und nie einer anderen Partei zugeteilt. */
export interface Placeholder {
  label: string;
  entity: string;
  lang: Lang;
  /** Herkunft (Stil, Rolle, eigener Platzhalter), für die der Eintrag aktuell gilt. */
  sig: string;
  /** Schreibweisen der Partei bei Vergabe; nach einem Abtrennen entscheidet die Rückführung danach. */
  names?: string[];
}
/** Wie Namen in der Datei für Dritte erscheinen. */
export type FileNames = 'redact' | 'neutral' | 'role';
/** Rollenkatalog: Wortlaut DE | IT | EN. */
export const roleTable: Record<Role, [string, string, string]> = {
  client: ['Mandantin', 'Mandante', 'Client'],
  applicant: ['Antragstellerin', 'Ricorrente', 'Applicant'],
  opponent: ['Gegenpartei', 'Controparte', 'Opposing party'],
  representative: ['Vertreterin', 'Rappresentante', 'Representative'],
  company: ['Gesellschaft', 'Società', 'Company'],
  witness: ['Zeugin', 'Testimone', 'Witness'],
  third: ['Dritte', 'Terzo', 'Third party'],
  plaintiff: ['Klägerin', 'Attore', 'Claimant'],
  defendant: ['Beklagte', 'Convenuto', 'Defendant'],
  taxpayer: ['Steuerpflichtige', 'Contribuente', 'Taxpayer'],
  employer: ['Arbeitgeberin', 'Datore di lavoro', 'Employer'],
  employee: ['Arbeitnehmerin', 'Lavoratore', 'Employee'],
};
export const roles = Object.keys(roleTable) as Role[];
export interface Entity {
  id: string;
  category: Category;
  names: string[];
  alias: string;
  mode: Mode;
  managed?: boolean;
  customAlias?: boolean;
  role?: Role;
  discoveredBy?: (Model | 'rule')[];
}
export interface Term {
  id: string;
  name: string;
  category: Category;
  /** Behandlung beim Erkennen; 'keep' wirkt als Ausnahme. */
  mode?: Mode;
}
export interface Finding {
  start: number;
  end: number;
  text: string;
  category: Category;
  sources: Source[];
  preset?: Mode;
  /** Eigene Zuordnung einer Stelle zu einer Partei. */
  party?: string;
}
export interface Hit extends Finding {
  key: string;
  entity: Entity;
  page: number;
  mode: Mode;
  /** Einzeln getroffene Entscheidung, die Sammeländerungen nicht überschreiben. */
  explicit: boolean;
}
/** Gezeichneter Bereich als Anteil der Seitenbreite/-höhe. */
export interface Area {
  id: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Abgedeckte Textstellen (Schlüssel in Doc.manual). */
  keys: string[];
}
export type Font = 'Courier' | 'Courier-Bold' | 'Helvetica' | 'Times-Roman' | 'Helvetica-Bold' | 'Helvetica-Oblique' | 'Helvetica-BoldOblique' | 'Times-Bold' | 'Times-Italic' | 'Times-BoldItalic' | 'Courier-Oblique' | 'Courier-BoldOblique';
export interface Row {
  color?: string;
  advances?: number[];
  displayWidth?: number;
  angle?: number;
  uncertain?: boolean;
  x: number;
  y: number;
  size: number;
  font: Font;
}
/** Geprüfte rechteckige Gestaltung in PDF-Koordinaten. */
export interface GraphicRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Page {
  wordSectionId?: string;
  lines: string[];
  scan: boolean;
  vector?: boolean;
  decoration?: 'paths' | 'mixed';
  rotation?: number;
  geometry?: { width: number; height: number; rows: Row[]; boxes?: GraphicRect[] };
}
export interface Doc {
  id: string;
  name: string;
  format: 'PDF' | 'DOCX';
  language: string;
  sample?: string;
  hash?: string;
  pages: Page[];
  choices: Record<string, Mode>;
  manual: Record<string, Finding>;
  areas?: Area[];
  /** Dokumentvorgabe je Partei (Vorrang vor der Mappenvorgabe). */
  partyModes?: Record<string, Mode>;
  /**
   * Beim Hinzufügen gewählt: nur diese Kategorien schwärzen, alle übrigen Fundstellen bleiben sichtbar. Gilt für
   * Parteien ohne ausdrückliche Entscheidung der Mappe; Dokument- und Einzelentscheidungen haben Vorrang.
   */
  only?: Category[];
  fileNames?: FileNames;
  /** Kennung der zuletzt exportierten Dateiausgabe. */
  exportSig?: string;
  /** Im Original gefundene Metadatenfelder (nur Feldnamen). */
  sourceMeta?: string[];
  lastExport?: string;
  imported?: boolean;
  attached: boolean;
  protectedExport: boolean;
  modelResults?: Partial<Record<Model, Finding[][]>>;
  previews?: string[];
}
export interface Project {
  id: string;
  name: string;
  ref: string;
  region: Pack;
  color: 'lime' | 'violet' | 'apricot';
  pinned: boolean;
  /** Einzeldokument ohne Mappe. */
  single?: boolean;
  docs: Doc[];
  entities: Entity[];
  terms: Term[];
  models: Model[];
  packs: Pack[];
  defaults: Record<Category, Mode>;
  labelStyle: LabelStyle;
  /** Bewusst abgelehnte Zuordnungsvorschläge. */
  dismissed: string[];
  register: Placeholder[];
  /**
   * H1: Stellen, die ein Platzhalter in herausgegebenem KI-Text tatsächlich ersetzt hat („Dokument#Schlüssel“).
   * Wächst nur; Rückgängig setzt es nicht zurück.
   */
  emitted?: Record<string, string[]>;
  /** KI-Text: Daten sichtbar lassen. */
  aiDates?: boolean;
  /** Ungesicherte Änderungen in dieser Sitzung (nicht gesichert). */
  unsaved?: boolean;
  lastOpened: number;
}
export interface Settings {
  thorough: boolean;
  packs: Pack[];
  defaults: Record<Category, Mode>;
  labelStyle: LabelStyle;
}
export interface Workspace {
  projects: Project[];
  office: Term[];
  settings: Settings;
}
export const defaultModes: Record<Category, Mode> = {
  person: 'alias',
  org: 'alias',
  place: 'redact',
  contact: 'redact',
  id: 'redact',
  tax: 'redact',
  bank: 'redact',
  date: 'redact',
  amount: 'keep',
  other: 'redact',
};
export const uuid = () => crypto.randomUUID();
/** Trennzeichen für zusammengesetzte Angaben in der Oberfläche. */
export const SEP = ' | ';
export const normalize = (s: string) =>
  s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
export const modelName = (m: Model) => (m === 'gliner' ? (desktop ? 'PseudoDoc AI' : 'GLiNER2.5 Multi') : 'BardsAI EU-PII v3');
export const documentCount = (n: number, t: Translate) =>
  n + ' ' + (n === 1 ? t('Dokument', 'documento', 'document') : t('Dokumente', 'documenti', 'documents'));
export function categoryName(c: Category, t: Translate) {
  return {
    person: t('Person', 'Persona', 'Person'),
    org: t('Organisation', 'Organizzazione', 'Organisation'),
    place: t('Ort und Adresse', 'Luogo e indirizzo', 'Place and address'),
    contact: t('Kontakt', 'Contatto', 'Contact'),
    id: t('Aktenzeichen und Nummer', 'Riferimento e numero', 'Reference and number'),
    tax: t('Steuernummer', 'Codice fiscale e P.IVA', 'Tax number'),
    bank: t('Bankverbindung', 'Coordinate bancarie', 'Bank details'),
    date: t('Datum', 'Data', 'Date'),
    amount: t('Betrag', 'Importo', 'Amount'),
    other: t('Begriff', 'Termine', 'Term'),
  }[c];
}
export function categoryShort(c: Category, t: Translate) {
  return {
    person: t('Personen', 'Persone', 'People'),
    org: t('Organisationen', 'Organizzazioni', 'Organisations'),
    place: t('Orte', 'Luoghi', 'Places'),
    contact: t('Kontakte', 'Contatti', 'Contacts'),
    id: t('Nummern', 'Numeri', 'Numbers'),
    tax: t('Steuer-Nr.', 'CF e P.IVA', 'Tax no.'),
    bank: t('Bank', 'Banca', 'Bank'),
    date: t('Daten', 'Date', 'Dates'),
    amount: t('Beträge', 'Importi', 'Amounts'),
    other: t('Begriffe', 'Termini', 'Terms'),
  }[c];
}
export const langOf = (language: string): Lang => {
  const l = language.toUpperCase();
  return l === 'IT' ? 'IT' : l === 'EN' ? 'EN' : 'DE';
};
export function roleName(r: Role, language: string) {
  return roleTable[r][['DE', 'IT', 'EN'].indexOf(langOf(language))]!;
}
export function modeName(m: Mode, t: Translate) {
  return {
    alias: t('Pseudonym', 'Pseudonimo', 'Pseudonym'),
    redact: t('Schwärzen', 'Oscura', 'Redact'),
    keep: t('Sichtbar', 'Visibile', 'Visible'),
  }[m];
}
export const sourceName = (s: Source, t: Translate) =>
  s === 'rule'
    ? t('Regel', 'Regola', 'Rule')
    : s === 'library'
      ? t('Bibliothek', 'Biblioteca', 'Library')
      : s === 'manual'
        ? t('Eigene Markierung', 'Selezione propria', 'Own selection')
        : s === 'area'
          ? t('Gezeichneter Bereich', 'Area disegnata', 'Drawn area')
          : s === 'region'
            ? t('Regionale Namensliste', 'Elenco regionale di nomi', 'Regional name list')
          : s === 'project'
            ? t('Bekannt aus der Mappe', 'Noto dal fascicolo', 'Known in this folder')
            : modelName(s);
/** Zahl mit passender Einzahl/Mehrzahl in der aktiven Sprache. */
export const plural = (n: number, t: Translate, de: [string, string], it: [string, string], en: [string, string]) =>
  n + ' ' + t(de[n === 1 ? 0 : 1], it[n === 1 ? 0 : 1], en[n === 1 ? 0 : 1]);
/** Anführungszeichen je Sprache: DE „…“, IT «…», EN “…”. */
export const quote = (text: string, t: Translate) => t('„' + text + '“', '«' + text + '»', '“' + text + '”');
/** „Alle … in diesem Dokument“ je Kategorie, grammatisch je Sprache. */
export function allInDocument(c: Category, t: Translate) {
  const it: Record<Category, string> = {
    person: 'Tutte le persone',
    org: 'Tutte le organizzazioni',
    place: 'Tutti i luoghi',
    contact: 'Tutti i contatti',
    id: 'Tutti i numeri',
    tax: 'Tutti i codici fiscali',
    bank: 'Tutte le coordinate bancarie',
    date: 'Tutte le date',
    amount: 'Tutti gli importi',
    other: 'Tutti i termini',
  };
  return t(
    'Alle ' + categoryShort(c, t) + ' in diesem Dokument',
    it[c] + ' in questo documento',
    'All ' + categoryShort(c, t).toLowerCase() + ' in this document',
  );
}

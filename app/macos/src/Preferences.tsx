import { useState, type ReactNode } from 'react';
import { macDesktop } from '../../pro/src/desktop';
import { ArrowUpRight, Check, LockKeyhole, SlidersHorizontal } from 'lucide-react';
import { categories, categoryName, type Translate } from '../../pro/src/types';

import {
  modes,
  description,
  profileName,
  applied,
  type Options,
  type Profile,
  type Rules,
  type Folder,
} from './core';
import { AuthorLink, Popup, type NativeStatus } from './shared';

type RuleProps = { t: Translate; r: Rules; set: (r: Rules) => void };
export function Profiles({ r, set, t }: RuleProps) {
  return (
    <>
      <div className="mx-options">
        {(['redact', 'alias', 'custom'] as Profile[]).map((k) => (
          <button key={k} aria-pressed={r.profile === k} onClick={() => set({ ...r, profile: k })}>
            {r.profile === k && <Check />}
            {profileName(k, t)}
          </button>
        ))}
      </div>
      <small>
        {t(
          'Manuelle Entscheidungen und Bibliotheken haben Vorrang.',
          'Le modifiche manuali e le biblioteche hanno priorità.',
          'Manual choices and library entries take priority.',
        )}
      </small>
    </>
  );
}
export function Categories({ r, set, t }: RuleProps) {
  return (
    <div>
      {categories.map((c) => (
        <div className="mx-line rule-line" key={c}>
          <b>{categoryName(c, t)}</b>
          <div className="seg push">
            {modes.map((m) => (
              <button
                key={m}
                className={applied(r, c) === m ? 'active' : ''}
                aria-pressed={applied(r, c) === m}
                onClick={() => set({ ...r, profile: 'custom', custom: { ...r.custom, [c]: m } })}
              >
                {description(m, t)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <label className="mx-line rule-line">
        {t('Platzhalter', 'Segnaposto', 'Placeholders')}
        <select
          className="push"
          value={r.style}
          onChange={(e) => set({ ...r, style: e.target.value === 'role' ? 'role' : 'number' })}
        >
          <option value="role">{t('Rolle · [Person A]', 'Ruolo · [Persona A]', 'Role · [Person A]')}</option>
          <option value="number">
            {t('Nummeriert · [Person 01]', 'Numerato · [Persona 01]', 'Numbered · [Person 01]')}
          </option>
        </select>
      </label>
    </div>
  );
}
export function Processing(props: RuleProps) {
  const { t } = props,
    [open, toggle] = useState(false);
  return (
    <section className="mx-card mx-profile">
      <div className="mx-line">
        <h2>{t('Verarbeitung', 'Elaborazione', 'Processing')}</h2>
        <SlidersHorizontal className="push" />
      </div>
      <Profiles {...props} />
      <button className="subtle" onClick={() => toggle(true)}>
        {t('Kategorien anpassen', 'Modifica categorie', 'Customise categories')} →
      </button>
      {open && (
        <Popup t={t} close={() => toggle(false)} title={t('Kategorien', 'Categorie', 'Categories')}>
          <Categories {...props} />
          <button className="primary" onClick={() => toggle(false)}>
            {t('Fertig', 'Fine', 'Done')}
          </button>
        </Popup>
      )}
    </section>
  );
}
export function Detection(props: RuleProps) {
  const { t } = props;
  return (
    <div className="mx-two">
      <section className="mx-card stack">
        <Profiles {...props} />
        <Categories {...props} />
        <small>
          {t(
            'Änderungen gelten für neue Analysen. Im Editor können Sie sie auf eine Datei anwenden.',
            'Modifiche valide per nuove analisi. Applicabili anche nell’editor.',
            'Changes apply to new analyses. You can apply them in the editor.',
          )}
        </small>
      </section>
      <aside className="stack">
        <section className="mx-card stack">
          <LockKeyhole />
          <h2>{t('Technische Details', 'Dettagli tecnici', 'Technical details')}</h2>
          <p>
            {t(
              'PseudoDoc nutzt eine eigene, lokal ausgeführte KI auf Basis von GLiNER2.5 Multi.',
              'PseudoDoc usa una propria IA locale basata su GLiNER2.5 Multi.',
              'PseudoDoc uses its own local AI based on GLiNER2.5 Multi.',
            )}{' '}
            <AuthorLink />{' '}
            {t(
              'hat sie mit Daten aus Südtirol, Nordtirol und dem Veneto trainiert.',
              'ha addestrato questa IA con dati di Alto Adige, Tirolo del Nord e Veneto.',
              'trained it on data from South Tyrol, North Tyrol and Veneto.',
            )}
          </p>
          <p>
            {t(
              'Lokale Regeln ergänzen die Erkennung von IBANs, Steuernummern, E-Mail-Adressen, Telefonnummern, Datumsangaben und Beträgen.',
              'Regole locali integrano il riconoscimento di IBAN, codici fiscali, email, telefoni, date e importi.',
              'Local rules also identify IBANs, tax IDs, email addresses, phone numbers, dates and amounts.',
            )}
          </p>
        </section>
        <section className="mx-card dark stack">
          <h2>
            {t('Individuelle Modellentwicklung', 'Sviluppo personalizzato', 'Custom model development')}
          </h2>
          <p>
            <AuthorLink />{' '}
            {t(
              'passt die Erkennung vor Ort an die Dokumente Ihres Unternehmens an.',
              'può adattare il riconoscimento ai documenti aziendali presso la vostra sede.',
              'can tailor detection to your documents on your premises.',
            )}
          </p>
          <AuthorLink button>
            {t('Zur Website', 'Visita il sito', 'Visit website')} <ArrowUpRight />
          </AuthorLink>
        </section>
      </aside>
    </div>
  );
}
type Props = {
  t: Translate;
  o: Options;
  set: (o: Options) => void;
  projects: Folder[];
  info: NativeStatus;
  action: (command: string) => void;
};
export function Settings({ o, t, set, projects, info, action }: Props) {
  const toggle = (key: keyof Options, label: string, explain?: string) => (
    <label className="mx-setting">
      <input
        type="checkbox"
        checked={key === 'background' ? o.background : !!o[key]}
        onChange={(e) => set({ ...o, [key]: e.target.checked })}
      />
      <span>
        {label}
        {explain && <small>{explain}</small>}
      </span>
    </label>
  );
  const field = (title: string, child: ReactNode) => (
    <label className="mx-line">
      {title}
      <span className="push">{child}</span>
    </label>
  );
  return (
    <div className="mx-two mx-settings">
      <div className="stack">
        <section className="mx-card stack">
          <h2>{t('Schnellverarbeitung', 'Elaborazione rapida', 'Quick processing')}</h2>
          <small>
            {t(
              'Im Finder unter Rechtsklick → Dienste verwendet „Benutzerdefiniert“ die eingestellten Kategorien.',
              'Nel Finder con clic destro → Servizi. “Personalizzato” usa le categorie configurate.',
              'In Finder via right-click → Services. “Custom” uses your configured categories.',
            )}
          </small>
          {field(
            macDesktop ? t('Kategorien', 'Categorie', 'Categories') : t('Profil', 'Profilo', 'Profile'),
            <select
              value={o.linked ? 'linked' : macDesktop ? 'custom' : o.fast.profile}
              onChange={(e) =>
                set({
                  ...o,
                  linked: e.target.value === 'linked',
                  fast:
                    e.target.value === 'linked' ? o.fast : { ...o.fast, profile: e.target.value as Profile },
                })
              }
            >
              <option value="linked">{t('Wie auf der Startseite', 'Come in Home', 'Same as Home')}</option>
              {((macDesktop ? ['custom'] : ['redact', 'alias', 'custom']) as Profile[]).map((p) => (
                <option key={p} value={p}>
                  {profileName(p, t)}
                </option>
              ))}
            </select>,
          )}
          {!o.linked && (macDesktop || o.fast.profile === 'custom') && (
            <Categories r={{ ...o.fast, profile: 'custom' }} set={(fast) => set({ ...o, fast })} t={t} />
          )}
          {toggle(
            'global',
            t('Globale Bibliothek verwenden', 'Usa biblioteca globale', 'Use global library'),
          )}
          {field(
            t('Projektbibliothek', 'Biblioteca progetto', 'Project library'),
            <select value={o.source} onChange={(e) => set({ ...o, source: e.target.value })}>
              <option value="">{t('Keine', 'Nessuna', 'None')}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {o.source && !projects.some((p) => p.id === o.source) && (
                <option value={o.source}>{t('Projekt fehlt', 'Progetto assente', 'Missing project')}</option>
              )}
            </select>,
          )}
          {toggle(
            'preview',
            t('Vor dem Speichern Ergebnis zeigen', 'Mostra anteprima', 'Preview before saving'),
          )}
          {toggle(
            'reveal',
            t('Ergebnisordner öffnen', 'Apri la cartella dei risultati', 'Open results folder'),
          )}
        </section>
        <section className="mx-card stack">
          <h2>{t('Ausgabeordner', 'Cartella di destinazione', 'Destination')}</h2>
          <div className="mx-line">
            <code>{info.destination}</code>
            <button className="secondary push" onClick={() => action('choose')}>
              {t('Ändern …', 'Cambia …', 'Change…')}
            </button>
          </div>
          {!info.writable && (
            <small role="alert">{t('Kein Schreibzugriff', 'Non scrivibile', 'Not writable')}</small>
          )}
          <div className="mx-example">
            <strong>{t('Beispiel', 'Esempio', 'Example')}</strong>
            <code>PseudoDoc_001/{t('Vertrag', 'Contratto', 'Contract')}_pseudodoc_redacted.pdf</code>
            <small>
              {t(
                'Originalnamen bleiben sichtbar. Prüfen Sie den Dateinamen vor der Weitergabe.',
                'Il nome originale resta visibile. Verificalo prima di condividere il file.',
                'Original filenames remain visible. Check the name before sharing.',
              )}
            </small>
          </div>
          {field(
            t('Automatisch kopieren', 'Copia automatica', 'Copy automatically'),
            <select value={o.auto} onChange={(e) => set({ ...o, auto: e.target.value as Options['auto'] })}>
              <option value="no">{t('Aus', 'No', 'Off')}</option>
              <option value="files">{t('Geprüfte Dateien', 'File verificati', 'Verified files')}</option>
              <option value="text">{t('Verarbeiteter Text', 'Testo elaborato', 'Processed text')}</option>
            </select>,
          )}
          {o.auto !== 'no' && (
            <small>
              {t(
                'macOS kann die Zwischenablage mit anderen Geräten synchronisieren.',
                'macOS può sincronizzare gli appunti con altri dispositivi.',
                'macOS may sync the clipboard across devices.',
              )}
            </small>
          )}
        </section>
        <section className="mx-card stack">
          <h2>{t('Weitere Optionen', 'Altre opzioni', 'More options')}</h2>
          {toggle(
            'imageFallback',
            t(
              'Bildausgabe als Ersatz erlauben',
              'Consenti immagini come alternativa',
              'Allow image fallback',
            ),
            t(
              'Nur bei Bedarf. Der Originaltext dieser Seiten ist danach nicht mehr durchsuchbar.',
              'Le pagine interessate non saranno ricercabili.',
              'Affected pages will no longer be searchable.',
            ),
          )}
          {toggle(
            'history',
            t('Als eigenes Projekt behalten', 'Conserva come progetto', 'Keep as a separate project'),
            t(
              'Speichert zusätzliche unverschlüsselte Originalkopien.',
              'Salva copie originali non cifrate.',
              'Stores additional unencrypted originals.',
            ),
          )}
        </section>
      </div>
      <aside className="stack">
        <section className="mx-card stack">
          <h2>macOS</h2>
          {toggle(
            'services',
            t('Finder-Aufträge annehmen', 'Accetta richieste Finder', 'Accept Finder jobs'),
          )}
          <small>
            {t(
              'macOS steuert die Sichtbarkeit im Menü „Dienste“.',
              'Finder → clic destro → Servizi. macOS gestisce visibilità e notifiche.',
              'Finder → right-click → Services. macOS controls visibility and notifications.',
            )}
          </small>
          <small>
            {t('Mitteilungen', 'Notifiche', 'Notifications')} ·{' '}
            {info.notifications === 0
              ? t('Noch nicht angefragt', 'Non richieste', 'Not requested')
              : info.notifications === 1
                ? t('Deaktiviert', 'Disattivate', 'Disabled')
                : info.notifications >= 2
                  ? t('Zugelassen', 'Consentite', 'Allowed')
                  : t('Unbekannt', 'Sconosciuto', 'Unknown')}
          </small>
          {toggle(
            'background',
            t(
              'Beim Schließen in der Menüleiste aktiv bleiben',
              'Resta nella barra dei menu alla chiusura',
              'Stay in menu bar after closing',
            ),
          )}
          <label className="mx-setting">
            <input type="checkbox" checked={info.login} onChange={() => action('login')} />
            <span>{t('Bei Anmeldung starten', 'Avvia al login', 'Launch at login')}</span>
          </label>
          <button className="secondary" onClick={() => action('reset')}>
            {t('Standard wiederherstellen', 'Ripristina predefiniti', 'Restore defaults')}
          </button>
        </section>
        <section className="mx-card stack">
          <h2>{t('Lokale Daten', 'Dati locali', 'Local data')}</h2>
          <details>
            <summary>{t('Speicherort anzeigen', 'Mostra percorso', 'Show storage path')}</summary>
            <code>{info.dir}</code>
          </details>
          <b>{(info.size / 1000000).toFixed(2)} MB</b>
          <p>
            {t(
              'Originalkopien und Projekte bleiben lokal lesbar, ohne zusätzliche App-Verschlüsselung. System-Backups können Kopien enthalten.',
              'Gli originali e i progetti restano leggibili senza ulteriore cifratura. I backup possono includerli.',
              'Local originals and projects have no additional app encryption. System backups may include them.',
            )}
          </p>
          <small className="mx-note">
            {macDesktop
              ? t(
                  'Zum Löschen aller lokalen App-Daten hier deinstallieren. Beim Verschieben der App im Finder bleiben die Daten erhalten.',
                  'Disinstalla da qui per eliminare i dati locali. Spostare l’app nel Finder lascia i dati sul Mac.',
                  'Uninstall here to delete local app data. Moving the app in Finder leaves the data on your Mac.',
                )
              : info.store
                ? t(
                    'Bei der Deinstallation löscht Windows alle lokalen Daten dieser Store-App. Projekte und Bibliotheken vorher sichern. Externe Dateien bleiben erhalten.',
                    'La disinstallazione elimina tutti i dati locali dell’app dello Store. Salva prima progetti e librerie. I file esterni restano intatti.',
                    'Uninstalling deletes all local data for this Store app. Back up projects and libraries first. External files are kept.',
                  )
                : t(
                    'Vor der Deinstallation der MSI-Version hier alle lokalen Daten löschen.',
                    'Elimina qui i dati locali prima di disinstallare la versione MSI.',
                    'Delete local data here before uninstalling the MSI version.',
                  )}
          </small>
          <button className="secondary danger" onClick={() => action('clear')}>
            {t('Alle lokalen Daten löschen', 'Elimina tutti i dati locali', 'Delete all local data')}
          </button>
          {macDesktop && (
            <button className="secondary danger" onClick={() => action('uninstall')}>
              {t('PseudoDoc deinstallieren …', 'Disinstalla PseudoDoc …', 'Uninstall PseudoDoc…')}
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}

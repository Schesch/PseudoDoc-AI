import { useEffect, useRef, useState, type MouseEventHandler } from 'react';
import { MobileDownload, mobileDownload } from './MobileDownload';
import { ArrowDown, ArrowUpRight, ChevronDown, Download, Menu, X } from 'lucide-react';
import { brand } from '../brand/config';
import { BrandLockup } from '../brand/BrandLockup';
import type { Locale } from '../i18n/editor';
import { copy } from './copy';
import { Demo } from './Demo';
import { Benchmark } from './Benchmark';
import { RedactionArt, Workflow } from './Scenes';
import { Subpage } from './Subpage';
import { pagePath, type PageKind } from './routes';

const langs: Locale[] = ['de', 'it', 'en'];
const anchors = ['features', 'ai', 'privacy', 'open', 'about', 'faq'];
const arrow = <ArrowUpRight size={17} aria-hidden="true" />;
type DownloadProps = { lang: Locale; onDownload: MouseEventHandler<HTMLAnchorElement> };
function Downloads({ lang, onDownload }: DownloadProps) {
  return (
    <div className="downloads">
      {['macOS', 'Windows'].map((os) => (
        <a
          key={os}
          className="button"
          onClick={onDownload}
          href={pagePath(lang, 'download') + '?os=' + os.toLowerCase()}
        >
          <Download size={18} />
          {os}
        </a>
      ))}
    </div>
  );
}

function Home({ lang, onDownload }: DownloadProps) {
  const c = copy[lang],
    editor = '/app/?lang=' + lang;
  return (
    <>
      <section className="hero-zone">
        <div className="wrap hero">
          <div>
            <h1>
              {c.hero[0]}{' '}
              <span>
                <b>PseudoDoc</b>
                {c.hero[1]!.slice('PseudoDoc'.length)}
              </span>
            </h1>
            <p className="lead">{c.intro}</p>
            <p className="availability">{c.free}</p>
            <Downloads lang={lang} onDownload={onDownload} />
            <p className="preview-note">{c.previewNote}</p>
            <a href={editor} className="button browser-action">
              {c.openEditor}
              {arrow}
            </a>
          </div>
          <RedactionArt lang={lang} />
        </div>
      </section>
      <div id="features">
        <Demo lang={lang} />
      </div>
      <Workflow lang={lang} />
      <Benchmark lang={lang} />
      <div className="wrap duo block">
        <section id="privacy">
          <p className="kicker">{c.privacy}</p>
          <h2>{c.privacyTitle}</h2>
          <ul>{c.privacyPoints.map(point => <li key={point}>{point}</li>)}</ul>
          <a className="link" href={pagePath(lang, 'privacy')}>
            {c.details}
            {arrow}
          </a>
        </section>
        <section id="open">
          <p className="kicker">Open Source</p>
          <h2>{c.sourceTitle}</h2>
          <p>{c.sourceBody}</p>
          <a className="link" href={pagePath(lang, 'licenses')}>
            {c.licenses}
            {arrow}
          </a>
          {brand.sourceUrl && brand.modelUrl && (
            <p className="links public-repos">
              <a href={brand.sourceUrl}>GitHub {arrow}</a>
              <a href={brand.modelUrl}>Hugging Face {arrow}</a>
            </p>
          )}
        </section>
      </div>
      <section id="about">
        <div className="wrap profile block">
          <div>
            <h2>{c.about}</h2>
            <p className="lead">{c.story}</p>
            <p>{c.story2}</p>
            <a className="byline" href={`https://www.alexlaimer.com/${lang}`}>
              <img loading="lazy" src={brand.personalMedia ? '/site/lion-only.png' : '/brand/icon-192.png'} width="48" height="52" alt="" />
              <span>
                <strong>Dr. Alex Laimer {arrow}</strong>
                {c.role}
              </span>
            </a>
            <div className="training">
              <h3>{c.service}</h3>
              <p>{c.offer}</p>
              <a className="link" href={`https://www.alexlaimer.com/${lang}/kontakt`}>
                {c.contact}
                {arrow}
              </a>
            </div>
          </div>
          {brand.personalMedia
            ? <img className="portrait" loading="lazy" src="/site/alex3.png" alt="Dr. Alex Laimer" />
            : <img className="portrait" loading="lazy" src="/brand/icon-512.png" alt="PseudoDoc" />}
        </div>
      </section>
      <section id="faq" className="wrap chapter block">
        <h2>{c.faqTitle}</h2>
        <div>
          {c.faq.map(([q, a], index) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>
                {a}
                {index === 0 && (
                  <>
                    {' '}
                    <a href={`https://www.alexlaimer.com/${lang}/kontakt`}>{c.quote}</a>
                  </>
                )}
              </p>
            </details>
          ))}
        </div>
      </section>
      <section className="closing">
        <div className="wrap">
          <h2>{c.end}</h2>
          <p>{c.endNote}</p>
          <Downloads lang={lang} onDownload={onDownload} />
          <a href={editor} className="button browser-action">
            {c.try}
            {arrow}
          </a>
        </div>
      </section>
    </>
  );
}

export function Landing({ lang, kind = 'home' }: { lang: Locale; kind?: PageKind }) {
  const c = copy[lang],
    [menu, setMenu] = useState(false),
    home = pagePath(lang, 'home');
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: Event) => {
      if (!header.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [menu]);
  const onDownload: MouseEventHandler<HTMLAnchorElement> = (event) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !mobileDownload()
    )
      return;
    event.preventDefault();
    if (menu) {
      setMenu(false);
      menuButton.current?.focus({ preventScroll: true });
    }
    document.querySelector<HTMLDialogElement>('#desktop-download')?.showModal();
  };
  const logo = (tone: 'light' | 'dark') => (
    <a
      className="brand-home"
      href={home}
      aria-label={c.home}
      onClick={(event) => {
        if (
          kind !== 'home' ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        setMenu(false);
        history.replaceState(history.state, '', home);
        document.querySelector<HTMLElement>('header .brand-home')?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: 'instant' });
      }}
    >
      <BrandLockup tone={tone} />
    </a>
  );
  return (
    <>
      <a className="skip" href="#main">
        {c.skip}
      </a>
      <header
        ref={header}
        className="site-header wrap"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menu) {
            setMenu(false);
            menuButton.current?.focus();
          }
        }}
      >
        {logo('light')}
        <button
          ref={menuButton}
          className="menu-button"
          aria-expanded={menu}
          aria-controls="site-nav"
          onClick={() => setMenu(!menu)}
          aria-label={c.menu}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <nav id="site-nav" className={menu ? 'open' : ''} aria-label={c.mainNav}>
          {anchors.map((a, i) => (
            <a key={a} href={home + '#' + a} onClick={() => setMenu(false)}>
              {c.nav[i]}
            </a>
          ))}
          <a className="mobile-download" onClick={onDownload} href={pagePath(lang, 'download')}>
            {c.download}
          </a>
        </nav>
        <div className="language-nav">
          <select
            aria-label={c.language}
            value={lang}
            onChange={(e) => {
              location.assign(pagePath(e.target.value, kind) + (kind === 'download' ? location.search : ''));
            }}
          >
            {langs.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
          {langs.map((l) => (
            <a
              key={l}
              href={pagePath(l, kind)}
              hrefLang={l}
              lang={l}
              aria-current={l === lang ? 'page' : undefined}
              onClick={(e) => {
                if (kind === 'download') e.currentTarget.search = location.search;
              }}
            >
              {l.toUpperCase()}
            </a>
          ))}
        </div>
        <a className="button header-cta" onClick={onDownload} href={pagePath(lang, 'download')}>
          {c.download}
          <ArrowDown size={16} />
        </a>
      </header>
      <main id="main">
        {kind === 'home' ? <Home lang={lang} onDownload={onDownload} /> : <Subpage lang={lang} kind={kind} />}
      </main>
      <footer className="dark">
        <div className="wrap">
          <div>
            {logo('dark')}
            <p>{c.footer}</p>
          </div>
          <nav>
            {(['download', 'docs', 'licenses', 'privacy', 'provider'] as const).map((k) => (
              <a key={k} href={pagePath(lang, k)} onClick={k === 'download' ? onDownload : undefined}>
                {c[k]}
              </a>
            ))}
            <a href={`/app/?lang=${lang}`}>{c.openEditor}</a>
          </nav>
          <p>© 2026 Dr. Alex Laimer</p>
        </div>
      </footer>
      <MobileDownload lang={lang} />
    </>
  );
}

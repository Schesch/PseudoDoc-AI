import { useEffect, useState } from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import type { Locale } from '../i18n/editor';
import { copy } from './copy';
import { useMobileDownload } from './MobileDownload';
import { brand, desktopRelease } from '../brand/config';
import { pages } from './pages';
import { notices } from './notices';
import { pagePath, type PageKind } from './routes';

function DownloadPage({ lang }: { lang: Locale }) {
  const c = copy[lang],
    p = pages[lang];
  const mobile = useMobileDownload();
  const [win, setWin] = useState<boolean>();
  useEffect(() => setWin(new URLSearchParams(location.search).get('os') === 'windows'), []);
  const { tag, macFile, macSha256, windowsPublished } = desktopRelease;
  const source = brand.sourceUrl;
  const macUrl = source && macSha256 && /^[a-f0-9]{64}$/.test(macSha256)
    ? source + '/releases/download/' + tag + '/' + macFile
    : null;
  const download = win
    ? windowsPublished ? 'https://apps.microsoft.com/detail/9P6HWRW5HJGF' : null
    : macUrl;
  const links = (highlightEditor: boolean) => (
    <div className="links">
      <a className={highlightEditor ? 'button browser-action' : 'link'} href={'/app/?lang=' + lang}>
        {c.try}
        <ArrowUpRight size={17} />
      </a>
      <a href={pagePath(lang, 'docs')}>{c.docs}</a>
    </div>
  );
  return (
    <section className="wrap download block">
      <div className={mobile === undefined ? 'device-pending' : undefined}>
        <h1>{c.download}</h1>
        {mobile !== false && (
          <div className="mobile-install">
            <h2 className="desktop-title">{c.desktopOnly}</h2>
            <p className="lead">{c.mobileInfo}</p>
            {links(true)}
          </div>
        )}
        {mobile !== true && (
          <div className="desktop-install">
            <p className="lead">{p.pending}</p>
            <div className="switch" role="group" aria-label={c.platform}>
              {['macOS', 'Windows'].map((os, i) => (
                <button
                  key={os}
                  aria-pressed={win === !!i}
                  onClick={() => {
                    setWin(!!i);
                    history.replaceState(null, '', '?os=' + os.toLowerCase());
                  }}
                >
                  {os}
                </button>
              ))}
            </div>
            <div aria-live="polite">
              {win === undefined ? null : download ? (
                <>
                  <p>{win ? p.storeHelp : p.macHelp}</p>
                  <a className="button native-download" href={download}>
                    <Download size={18} />
                    {win ? 'Windows | Microsoft Store' : 'macOS | Apple silicon (DMG)'}
                  </a>
                  {!win && <p className="fine checksum">SHA-256 <code>{macSha256}</code></p>}
                </>
              ) : (
                <>
                  <p>{win ? p.win : p.mac}</p>
                  <button className="button" disabled>
                    <Download size={18} />
                    {win ? 'Windows' : 'macOS'} ({p.disabled})
                  </button>
                </>
              )}
            </div>
            {brand.sourceUrl && (
              <p className="fine">
                <a href={brand.sourceUrl + '/tree/' + tag}>{p.release}</a>
              </p>
            )}
            <section className="web-install">
              <h2>{p.install}</h2>
              <p>{p.installHelp}</p>
              {links(true)}
            </section>
          </div>
        )}
      </div>
      <figure>
        <a href="/site/editor-mac.png">
          <img src="/site/editor-mac.png" alt={p.caption} />
        </a>
        <figcaption>{p.caption}</figcaption>
      </figure>
    </section>
  );
}

export function Subpage({ lang, kind }: { lang: Locale; kind: Exclude<PageKind, 'home'> }) {
  const p = pages[lang],
    c = copy[lang];
  if (kind === 'download') return <DownloadPage lang={lang} />;
  return (
    <article className="wrap prose block">
      <h1>{c[kind]}</h1>
      {kind === 'docs' && (
        <>
          {p.guide.map(([title, text]) => (
            <section key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))}
          <a className="button" href={'/app/?lang=' + lang}>
            {c.openEditor}
          </a>
        </>
      )}
      {kind === 'provider' && (
        <>
          <h2>Alex Laimer</h2>
          <p>{p.job}</p>
          <p>
            {p.address}
            <br />
            {p.vat} IT03330870217
          </p>
          <p>
            <a href="mailto:info@alexlaimer.com">info@alexlaimer.com</a>
            <br />
            <a href="tel:+393401430386">+39 340 1430386</a>
          </p>
          <a href={'https://www.alexlaimer.com/' + lang}>www.alexlaimer.com</a>
        </>
      )}
      {kind === 'privacy' && (
        <>
          <h2>Desktop</h2>
          <p>{p.local}</p>
          <p><strong>Windows · Microsoft Store</strong><br />{p.windowsPrivacy}</p>
          <p><strong>macOS</strong><br />{p.macPrivacy}</p>
          <p>{p.external}</p>
          <h2>Web</h2>
          {notices[lang].privacy.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <p><a href="https://www.cloudflare.com/privacypolicy/">Cloudflare | {c.privacy}</a></p>
          <a href={pagePath(lang, 'provider')}>{c.provider}</a>
        </>
      )}
      {kind === 'licenses' && (
        <>
          <p>{c.sourceBody}</p>
          <p>{p.open}</p>
          <h2>Web</h2>
          {notices[lang].licenses.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <p className="links">
            <a href="/source.zip" download>{lang === 'de' ? 'Quellcode' : lang === 'it' ? 'Codice sorgente' : 'Source code'} (ZIP)</a>
            {brand.sourceUrl && <a href={brand.sourceUrl}>GitHub</a>}
            {brand.modelUrl && <a href={brand.modelUrl}>Hugging Face</a>}
            <a href="/licenses/THIRD-PARTY.txt">Third-party notices</a>
            <a href="/licenses/LICENSE">AGPL-3.0-or-later</a>
          </p>
        </>
      )}
    </article>
  );
}

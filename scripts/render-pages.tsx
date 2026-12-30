import { renderToString } from 'react-dom/server';
import { mkdir, writeFile } from 'node:fs/promises';
import { kinds, pagePath } from '../src/marketing/routes';
import { Landing } from '../src/marketing/Landing';
import { pages } from '../src/marketing/pages';
import { copy } from '../src/marketing/copy';
import { brand } from '../src/brand/config';
import type { Locale } from '../src/i18n/editor';
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const langs: Locale[] = ['de', 'it', 'en'];
for (const lang of langs)
  for (const kind of kinds) {
    const path = pagePath(lang, kind),
      c = copy[lang],
      p = pages[lang];
    const description = {
      home: c.metaDescription,
      privacy: p.privacyDescription,
      provider: 'Alex Laimer, ' + p.job,
      licenses: p.licenseDescription,
      docs: p.docsDescription,
      download: p.pending,
    }[kind];
    const socialTitle = kind === 'home' ? c.metaTitle : `${c[kind]} | ${brand.name}`;
    const html = `<!doctype html><html lang="${lang}"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><link rel="stylesheet" href="/src/marketing/marketing.css"/><meta name="theme-color" content="#ffffff"/><title>${esc(brand.name)}</title><meta name="description" content="${esc(description)}"/><link rel="canonical" href="${brand.publicOrigin}${path}"/>${langs.map((l) => `<link rel="alternate" hreflang="${l}" href="${brand.publicOrigin}/${l}/${kind === 'home' ? '' : `${kind}/`}"/>`).join('')}<link rel="alternate" hreflang="x-default" href="${brand.publicOrigin}/de/${kind === 'home' ? '' : `${kind}/`}"/><meta property="og:title" content="${esc(socialTitle)}"/><meta property="og:description" content="${esc(description)}"/><meta property="og:type" content="website"/><meta property="og:url" content="${brand.publicOrigin}${path}"/><meta property="og:image" content="${brand.publicOrigin}/brand/og-${lang}.png"/><meta name="twitter:card" content="summary_large_image"/><link rel="preload" as="font" type="font/woff2" crossorigin="" href="/node_modules/@fontsource-variable/hubot-sans/files/hubot-sans-latin-wght-normal.woff2"/><link rel="preload" as="font" type="font/woff2" crossorigin="" href="/node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wght-normal.woff2"/><link rel="icon" type="image/png" sizes="32x32" href="/src/brand/tab-icon.png"/><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"/></head><body><div id="root">${renderToString(<Landing lang={lang} kind={kind} />)}</div><script type="module" src="/src/marketing/main.tsx"></script></body></html>`;
    await mkdir(`.${path}`, { recursive: true });
    await writeFile(`.${path}index.html`, html);
  }
await writeFile(
  'index.html',
  `<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta http-equiv="refresh" content="0;url=/de/"/><title>${brand.name}</title><link rel="icon" type="image/png" sizes="32x32" href="/src/brand/tab-icon.png"/><link rel="canonical" href="${brand.publicOrigin}/de/"/></head><body><a href="/de/">${brand.name}</a></body></html>`,
);
await writeFile(
  'public/robots.txt',
  `User-agent: *\nDisallow: /app/\nSitemap: ${brand.publicOrigin}/sitemap.xml\n`,
);
await writeFile(
  'public/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${langs.flatMap((l) => kinds.map((k) => `<url><loc>${brand.publicOrigin}/${l}/${k === 'home' ? '' : `${k}/`}</loc></url>`)).join('')}</urlset>`,
);

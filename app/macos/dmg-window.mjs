/** Finder platziert beide echten Symbole und ihre lokalisierten Namen über diesem Hintergrund. */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const target = process.argv[2];
const logo = await readFile(new URL('../../src/brand/pseudodoc-logo-on-dark.svg', import.meta.url), 'base64');
const font = await readFile(
  createRequire(import.meta.url).resolve('@fontsource-variable/mona-sans/files/mona-sans-latin-wght-normal.woff2'),
  'base64',
);
const html = `<!doctype html>
<meta charset="UTF-8">
<style>
@font-face { font-family: Mona; font-weight: 200 900; src: url(data:font/woff2;base64,${font}) }
* { box-sizing: border-box }
body { margin: 0; background: #f4f5f3; color: #161923; font: 520 15px/1.35 Mona }
header { background: #161923; height: 92px; padding: 22px 40px; display: flex; justify-content: space-between; align-items: center }
main { height: 204px; display:grid; place-items:center; padding-bottom: 20px; background: linear-gradient(white, #f4f5f3) }
footer { margin: 0 42px; border-top: 1px solid #d5dad6; padding-top: 20px; display: grid; grid-template-columns: auto auto; justify-content: center; align-items:center; gap: 7px 18px }
b { font-size: 11px; font-weight: 720; letter-spacing: .1em; color: #606670 }
</style>
<header>
  <img src="data:image/svg+xml;base64,${logo}" height="48" alt="PseudoDoc">
  <svg width="177" height="46" viewBox="0 0 177 46" fill="#373c48">
    <rect x="34" width="93" height="10" rx="5"/><rect x="134" width="43" height="10" rx="5"/>
    <rect y="18" width="60" height="10" rx="5"/><rect x="67" y="18" width="110" height="10" rx="5"/>
    <rect x="48" y="36" width="57" height="10" rx="5"/><rect x="112" y="36" width="65" height="10" rx="5" fill="#d9f28a"/>
  </svg>
</header>
<main>
  <svg width="160" height="64" viewBox="0 0 160 64" fill="none">
    <circle cx="80" cy="32" r="31" fill="#d9f28a"/>
    <path d="M66 32H94M82 20L94 32L82 44" stroke="#161923" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
</main>
<footer>
  <b>DE</b><span>PseudoDoc in den Ordner „Programme“ ziehen.</span>
  <b>IT</b><span>Trascina PseudoDoc nella cartella Applicazioni.</span>
  <b>EN</b><span>Drag PseudoDoc to the Applications folder.</span>
</footer>`;

const browser = await chromium.launch();
try {
  for (const scale of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 700, height: 492 }, deviceScaleFactor: scale, offline: true });
    await page.setContent(html);
    await page.evaluate(async () => {
      await document.images[0].decode();
      await document.fonts.ready;
      if (!document.fonts.check('520 15px Mona') || document.body.scrollHeight > innerHeight) throw Error();
    });
    await page.screenshot({ path: join(target, scale === 1 ? 'window.png' : 'window@2x.png') });
    await page.close();
  }
} finally {
  await browser.close();
}

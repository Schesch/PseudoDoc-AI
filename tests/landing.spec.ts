import { test, expect } from '@playwright/test';
import { kinds, pagePath } from '../src/marketing/routes';
import { brand, desktopRelease } from '../src/brand/config';
import { copy } from '../src/marketing/copy';

const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:4175';
for (const lang of ['de', 'it', 'en'] as const) {
  test('Marketing ' + lang + ': Seiten, Downloads, Demo und regionaler Vergleich', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    page.on('request', (r) => {
      if (!r.url().startsWith(origin + '/') || /\/(models|ocr)\//.test(r.url())) errors.push(r.url());
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const kind of kinds) {
      await page.goto(origin + pagePath(lang, kind));
      expect(await page.title()).toBe('PseudoDoc');
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        'https://pseudodoc.org' + pagePath(lang, kind),
      );
      if (kind === 'privacy') {
        await expect(page.locator('main')).toContainText('Microsoft Store');
        await expect(page.locator('main')).toContainText('Finder');
      }
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 390, 768, 1024, 1180, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, kind + ' @ ' + width).toBe(0);
        if (kind === 'home') {
          const offsets = await page.evaluate(() => {
            const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
            const differences = ['.hero', '.closing'].flatMap((area) => {
              const button = rect(area + ' .browser-action');
              return [
                button.left - rect(area + ' .downloads a').left,
                button.right - rect(area + ' .downloads a:last-child').right,
              ];
            });
            if (innerWidth > 900) {
              for (const selector of [' h2+:is(p,ul)', ' .link']) {
                differences.push(rect('#privacy' + selector).top - rect('#open' + selector).top);
              }
            }
            return differences.map(Math.abs);
          });
          expect(Math.max(...offsets), 'Ausrichtung @ ' + width).toBeLessThan(1);
        }
      }
    }
    await page.goto(origin + pagePath(lang, 'home'));
    await expect(page.locator('tbody tr')).toHaveCount(7);
    await expect(page.locator('tbody tr:last-child td')).toHaveText(
      ['56 %', '96 %'],
    );
    await expect(page.locator('.features, a[href$="/ai/"],#ai small')).toHaveCount(0);
    if (brand.sourceUrl && brand.modelUrl) {
      await expect(page.locator('#open').getByRole('link', {name:'GitHub', exact:true})).toHaveAttribute('href', brand.sourceUrl);
      await expect(page.locator('#open').getByRole('link', {name:'Hugging Face', exact:true})).toHaveAttribute('href', brand.modelUrl);
    }
    const c = copy[lang];
    await expect(page.locator('h1')).toHaveText(c.hero.join(' '));
    for (const example of ['1', '2']) {
      await page.locator('.demo-bar select').selectOption(example);
      await page.locator('.modes button').nth(0).click();
      await expect(page.locator('.sample-output')).toContainText('Nora Testini');
      await page.locator('.modes button').nth(2).click();
      await expect(page.locator('.sample-output')).not.toContainText('Nora Testini');
      await expect(page.locator('.sample-output .alias').first()).toHaveText('[' + c.company + ' 1]');
      await page.locator('.modes button').nth(1).click();
      await expect(page.locator('.sample-output .ink-mask').first()).toBeVisible();
    }
    await page.locator('.workflow .switch button').last().click();
    await expect(page.locator('.window-title')).toHaveText('Explorer');
    await page.locator('.step-tabs button').nth(1).click();
    await expect(page.locator('.context .chosen')).toHaveText(c.alias);
    await page.locator('.step-tabs button').nth(2).click();
    await expect(page.locator('.draft')).toContainText(c.outputFile);
    await expect(page.locator('.draft .alias')).toHaveCount(4);
    for (const os of ['macOS', 'Windows']) {
      await page.locator('.hero .downloads').getByText(os).click();
      await expect(page.locator('.switch [aria-pressed=true]')).toHaveText(os);
      const available = os === 'macOS' ? desktopRelease.macSha256 : desktopRelease.windowsPublished;
      if (available) {
        const url = os === 'macOS'
          ? brand.sourceUrl + '/releases/download/' + desktopRelease.tag + '/PseudoDoc-' + desktopRelease.tag.slice(1) + '-macOS-arm64.dmg'
          : 'https://apps.microsoft.com/detail/9P6HWRW5HJGF';
        await expect(page.locator('main .native-download')).toHaveAttribute('href', url);
        if (os === 'macOS') {
          await expect(page.locator('main .native-download')).toContainText('DMG');
          await expect(page.locator('.checksum code')).toHaveText(desktopRelease.macSha256!);
        }
      } else {
        await expect(page.locator('main button:disabled')).toContainText(os);
        await expect(page.locator('main .native-download')).toHaveCount(0);
      }
      await expect(page.locator('.web-install a.browser-action')).toHaveAttribute('href','/app/?lang=' + lang);
      if (brand.sourceUrl) await expect(page.locator('.desktop-install .fine a')).toHaveAttribute(
        'href', brand.sourceUrl + '/tree/' + desktopRelease.tag,
      );
      await page.goBack();
    }
    // Ein schmales Desktopfenster erlaubt weiterhin die Auswahl des Installationspakets.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.closing .downloads').getByText('Windows').click();
    await expect(page.locator(desktopRelease.windowsPublished ? 'main .native-download' : 'main button:disabled')).toContainText('Windows');
    expect(errors).toEqual([]);
  });
}

test('Vor der Plattformwahl erscheint kein unpassender nativer Download', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(origin + '/de/download/?os=windows');
    await expect(page.locator('.native-download')).toHaveCount(0);
    await expect(page.locator('.web-install .browser-action')).toBeVisible();
  } finally {
    await page.close();
  }
});

test.describe('Mobil', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    reducedMotion: 'reduce',
  });
  for (const lang of ['de', 'it', 'en'] as const) {
    test('Download und Demo ' + lang, async ({ page }) => {
      const start = origin + pagePath(lang, 'home');
      const c = copy[lang];
      await page.goto(start);
      const notice = page.getByRole('dialog', { name: c.desktopOnly });
      const checkNotice = async () => {
        await expect(notice).toBeVisible();
        await expect(notice).toContainText(c.mobileInfo);
        await expect(notice.getByRole('link')).toHaveAttribute('href', '/app/?lang=' + lang);
        await expect(page).toHaveURL(start);
      };
      for (const link of await page.locator('.downloads a, footer a[href$="/download/"]').all()) {
        await link.tap();
        await checkNotice();
        await notice.getByRole('button', { name: c.close }).tap();
        await expect(notice).toBeHidden();
        await expect(link).toBeInViewport();
      }
      await page.locator('.menu-button').tap();
      await page.locator('.mobile-download').tap();
      await checkNotice();
      await page.keyboard.press('Escape');
      await expect(notice).toBeHidden();
      await expect(page.locator('.menu-button')).toHaveAttribute('aria-expanded', 'false');
      await page.locator('.sample-toggle button').first().tap();
      await page.locator('.sample-input .sample-hit').first().tap();
      await page.locator('.modes button').last().tap();
      await expect(page.locator('.sample-output .alias').first()).toBeVisible();
      await page.locator('.sample-toggle button').first().tap();
      await page.locator('.modes button').nth(1).tap();
      await expect(page.locator('.sample-output .ink-mask').first()).toBeVisible();
      await page.setViewportSize({ width: 844, height: 390 });
      await page.locator('.header-cta').tap();
      await checkNotice();
      await page.touchscreen.tap(8, 8);
      await expect(notice).toBeHidden();
      await page.goto(start + 'download/?os=windows');
      await expect(page.locator('main')).toContainText(c.mobileInfo);
      await expect(page.locator('main button:disabled')).toHaveCount(0);
      await expect(page.locator('main .browser-action')).toHaveAttribute('href', '/app/?lang=' + lang);
    });
  }
  test('Direkter Downloadlink vor dem Laden von JavaScript', async ({ page }) => {
    await page.route('**/*', (route) =>
      route.request().resourceType() === 'script' ? route.abort() : route.continue(),
    );
    await page.goto(origin + '/de/download/?os=windows');
    await expect(page.locator('main .desktop-title')).toBeVisible();
    await expect(page.locator('main .mobile-install .browser-action')).toBeVisible();
    await expect(page.locator('main .switch')).toBeHidden();
  });
  test('Sprachwahl und Menü auf kleinen Geräten', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await page.goto(origin + '/de/');
    await page.locator('.language-nav select').selectOption('it');
    await expect(page).toHaveURL(origin + '/it/');
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator('.menu-button').tap();
    await page.locator('.mobile-download').tap();
    const notice = page.getByRole('dialog');
    await expect(notice).toBeVisible();
    await expect(notice.getByRole('link')).toBeInViewport({ ratio: 1 });
    await notice.getByRole('link').tap();
    await expect(page).toHaveURL(origin + '/app/?lang=it');
  });
});

test('Marketing Startseite vor JavaScript formatiert, Logo ohne erneuten Seitenabruf', async ({ page }) => {
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route('**/*', async (r) => {
    if (r.request().resourceType() === 'script') await wait;
    await r.continue();
  });
  try {
    await page.goto(origin + '/de/', { waitUntil: 'commit' });
    await expect(page.locator('head link[rel="stylesheet"]').first()).toBeAttached();
    await expect(page.locator('.hero')).toHaveCSS('display', 'grid');
    await expect(page.locator('.browser-action').first()).toHaveCSS('background-color', 'rgb(255, 223, 96)');
  } finally {
    resume();
  }
  await page.waitForLoadState('networkidle');
  let reloads = 0;
  page.on('request', (req) => {
    if (req.resourceType() === 'document') reloads++;
  });
  for (const selector of ['header', 'footer']) {
    await page.evaluate(() => {
      location.hash = 'faq';
    });
    await page.locator(selector + ' .brand-home').click();
    await expect(page).toHaveURL(origin + '/de/');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  }
  expect(reloads).toBe(0);
});

test('Installierbare Web-App bleibt auf den Editor begrenzt', async ({page, browserName, request}) => {
  await page.goto(origin + '/app/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/app/manifest.webmanifest');
  const response = await request.get(origin + href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toMatch(/^application\/(manifest\+)?json/);
  const manifest = await response.json();
  expect(manifest).toMatchObject({name:'PseudoDoc Web', id:'/app/', scope:'/app/', start_url:'/app/', display:'standalone'});
  for (const icon of manifest.icons) {
    expect(icon.src).toMatch(/^\/brand\/icon-(192|512)\.png$/);
    const file = await request.get(origin + icon.src);
    expect(file.ok()).toBe(true);
    const bytes = await file.body();
    expect(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20)).toBe(icon.sizes);
  }
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const { errors } = await cdp.send('Page.getAppManifest');
    expect(errors).toEqual([]);
    const eligibility = await cdp.send('Page.getInstallabilityErrors');
    expect(eligibility.installabilityErrors).toEqual([]);
  }
});

test('Original-Logo in Kopf und Fuß, genügend Platz für Sprache und Menü', async ({page}) => {
  await page.goto(origin + '/de/');
  for (const [area, name] of [['header', 'pseudodoc-logo'], ['footer', 'pseudodoc-logo-on-dark']]) {
    const img = page.locator(area + ' .brand-home img');
    await expect(img).toBeVisible({timeout:3000});
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    expect(await img.evaluate((el: HTMLImageElement) => el.currentSrc)).toBe(origin + '/brand/' + name + '.svg');
  }
  for (const [width, height] of [[320,568], [375,812]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const boxes = await page.locator('header .brand-home, header .language-nav, header .menu-button')
      .evaluateAll(els => els.map(el => el.getBoundingClientRect()).sort((a,b) => a.left-b.left));
    expect(boxes).toHaveLength(3);
    expect(boxes.every((r,i) => r.width > 0 && (!i || boxes[i-1].right <= r.left))).toBe(true);
  }
});

for (const lang of ['de', 'it', 'en'] as const) {
  test('Kurzer Tab-Titel, Vorschau und Umbruch ' + lang, async ({page}) => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(origin + '/' + lang + '/');
    const c = copy[lang];
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content',
      lang === 'de' ? 'PseudoDoc | PDF und Word lokal schwärzen und pseudonymisieren' : c.metaTitle);
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]'])
      await expect(page.locator(selector)).toHaveAttribute('content', c.metaDescription);
    await expect(page.locator('.hero .preview-note')).toHaveText(c.previewNote);
    await expect(page.locator('main')).not.toContainText('948');
    await expect(page.locator('.gain strong')).toHaveText('+40');
    await expect(page.locator('#privacy li')).toHaveText(c.privacyPoints);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[1440,748], [375,812], [320,568]]) {
      await page.setViewportSize({width,height});
      if (width === 1440) {
        for (const link of await page.locator('.hero .button').all())
          await expect(link).toBeInViewport({ratio:1, timeout:2000});
      } else {
        const wide = await page.locator('main *').evaluateAll(nodes => nodes
          .filter(n => n.getBoundingClientRect().width > innerWidth + 0.5)
          .map(n => n.tagName + '.' + n.getAttribute('class')));
        expect(wide).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
    }
  });
}

test('Mobile Demo beginnt in Bearbeiten und nutzt die Platzhalter des Editors', async ({page}) => {
  await page.setViewportSize({width:375,height:812});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(origin+'/de/');
  expect(await page.locator('.sample-toggle button[aria-pressed=true]').textContent()).toBe('Bearbeiten');
  await expect(page.locator('.sample-input')).toBeVisible();
  await page.locator('.modes button').last().click();
  expect(await page.locator('.sample-output .alias').first().textContent()).toBe('[Organisation\u00a01]');
  expect(await page.locator('.sample-count').textContent()).toMatch(/\d\u00a0\p{L}/u);
  await page.locator('.step-tabs button').first().click();
  const pointer = await page.locator('.file .pointer').boundingBox();
  const file = await page.locator('.file').boundingBox();
  expect(pointer!.y+pointer!.height).toBeLessThan(file!.y+file!.height-20);
});

test('Die Downloadseite trennt Vorschau, Quellen und Browser-Installation',async({page})=>{
  await page.goto(origin+'/de/download/?os=macos');
  await expect(page.locator('.web-install')).toBeVisible();
  expect(await page.locator('.web-install h2').textContent()).toBe('Als App installieren');
  await expect(page.locator('.web-install')).toContainText('rund 630 MB');
  await expect(page.locator('.desktop-install .fine a')).toHaveText('Quellcode auf GitHub');
  await expect(page.locator('main')).toContainText('noch eine Vorschauversion');
});

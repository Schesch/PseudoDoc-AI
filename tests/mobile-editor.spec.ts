import { expect, test, type Page } from '@playwright/test';

const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:4175';
test.use({ hasTouch: true });

async function example(page: Page, lang = 'de', format = 'pdf') {
  await page.goto(origin + '/app/?lang=' + lang + '&beispiel=1');
  await expect(page).toHaveTitle('PseudoDoc');
  await page.getByTestId('sample-format').selectOption(format);
  await page.getByTestId('sample-start').click();
  await expect(page.getByTestId('export')).toBeEnabled({ timeout: 120000 });
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const bar of await page.locator('.workspace-top, .viewer-toolbar:visible, .prepare-dialog[open]').all())
    expect(await bar.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

for (const [width, height] of [[375, 812], [320, 568]] as const) {
  test('Fundstellen, Seitengröße und Zoom bei ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await example(page);
    const network: string[] = [];
    page.on('request', r => { if (/^https?:/.test(r.url())) network.push(r.url()); });
    const panes = page.locator('.mobile-panes[role=group]');
    const findings = panes.getByRole('button', { name: /^Fundstellen \(\d+\)$/ });
    const document = panes.getByRole('button', { name: 'Dokument', exact: true });
    const stage = page.locator('.document-stage');
    await expect(findings).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.findings')).toBeVisible();
    await expect(stage).toBeHidden();
    expect((await page.locator('.document-heading h1').boundingBox())!.x).toBeGreaterThanOrEqual(8);
    await fits(page);
    await document.click();
    await expect(document).toHaveAttribute('aria-pressed', 'true');
    await expect(stage).toBeVisible();
    await expect(page.locator('.findings')).toBeHidden();
    const paper = page.locator('.paper canvas');
    const pageWidth = () => paper.evaluate(el => el.getBoundingClientRect().width);
    const space = (await stage.boundingBox())!.width;
    await expect.poll(pageWidth).toBeLessThanOrEqual(space);
    const initial = await pageWidth();
    expect(initial).toBeGreaterThanOrEqual(space * 0.85);
    const modes = page.locator('.viewer-mode button');
    expect(await modes.allInnerTexts()).toEqual(['Original', 'Bearbeiten', 'Ergebnis']);
    for (const button of await page.locator('.viewer-mode button,.zoom-controls button').all()) {
      await expect(button).toBeVisible();
      const bounds = (await button.boundingBox())!;
      expect(Math.min(bounds.height, bounds.width)).toBeGreaterThanOrEqual(44);
    }
    const zoom = page.locator('.zoom-controls button');
    await zoom.last().click();
    await expect.poll(pageWidth).toBeGreaterThan(initial);
    expect(await stage.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    await fits(page);
    await findings.click();
    await document.click();
    await zoom.first().click();
    await expect.poll(pageWidth).toBe(initial);
    await findings.click();
    await page.locator('.group-name').first().click();
    await expect(document).toHaveAttribute('aria-pressed', 'true');
    const hit = page.locator('.hit-overlay.selected').first();
    await expect(hit).toBeInViewport();
    await hit.tap();
    await expect(page.locator('.floating-card')).toBeVisible();
    await fits(page);
    expect(network).toEqual([]);
  });
}

test('KI-Dialog hält Aktionen erreichbar und erklärt gemischte Schwärzungen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await example(page);
  const trigger = page.getByRole('button', { name: 'Für KI vorbereiten' });
  expect(await trigger.innerText()).toBe('Für KI');
  await trigger.click();
  const dialog = page.locator('.prepare-dialog');
  const copy = dialog.getByRole('button', { name: 'Text kopieren' });
  const hint = dialog.getByText('█ = geschwärzt, zum Beispiel Text in Bildern.');
  const hasBlock = (await dialog.locator('pre').innerText()).includes('█');
  await expect(hint).toHaveCount(hasBlock ? 1 : 0);
  await dialog.locator('summary').click();
  await dialog.getByRole('checkbox').first().check();
  await expect(hint).toBeVisible();
  for (const y of [0, 10000]) {
    await dialog.evaluate((el, y) => { el.scrollTop = y; }, y);
    await expect(copy).toBeInViewport({ ratio: 0.99 });
    await fits(page);
  }
  await dialog.getByRole('button', { name: 'Schwärzen', exact: true }).click();
  await expect(hint).toHaveCount(0);
});

for (const lang of ['it', 'en']) test('PDF und Word ohne Überlauf in ' + lang, async ({ page }) => {
  for (const format of ['pdf', 'docx']) {
    await page.setViewportSize({ width: 375, height: 812 });
    await example(page, lang, format);
    await fits(page);
    await page.locator('.group-name').first().click();
    await expect(page.locator('.document-stage')).toBeVisible();
    await fits(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await fits(page);
    await page.locator('.prepare-text').click();
    await expect(page.locator('.prepare-dialog pre')).toBeVisible();
    await fits(page);
    await page.keyboard.press('Escape');
    page.once('dialog', d => d.accept());
    await page.locator('.close-document').click();
  }
});

test('Zwei Bereiche am Desktop und Wechsel mit geschlossener Seitenleiste', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await example(page);
  await expect(page.locator('.mobile-panes')).toBeHidden();
  const stage = (await page.locator('.document-stage').boundingBox())!;
  const findings = page.locator('.findings');
  expect(stage.x + stage.width).toBeLessThanOrEqual((await findings.boundingBox())!.x);
  await page.locator('.panel-toggle').click();
  await expect(findings).toBeHidden();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(findings).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(findings).toBeHidden();
});

test('Im Querformat bleibt Platz für das Dokument', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await example(page);
  await page.locator('.mobile-panes button').first().click();
  const stage = page.locator('.document-stage');
  expect((await stage.boundingBox())!.height).toBeGreaterThanOrEqual(120);
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toBeInViewport({ ratio: 0.99 });
  await fits(page);
});

for (const format of ['pdf', 'docx']) test('Vom Ergebnis zu einer sichtbaren Fundstelle in ' + format, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await example(page, 'de', format);
  const panes = page.locator('.mobile-panes button');
  const group = page.locator('.finding-group').last();
  await group.locator('.group-toggle').click();
  await expect(group.locator('.group-toggle')).toHaveAttribute('aria-pressed', 'true');
  const undo = page.locator('.undo-notice button').first();
  expect(await undo.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await panes.first().click();
  const modes = page.locator('.viewer-mode button');
  await modes.last().click();
  await expect(modes.last()).toHaveAttribute('aria-pressed', 'true');
  await panes.last().click();
  await group.locator('.group-name').click();
  await expect(modes.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hit-overlay.selected,.word-mark.selected').first()).toBeInViewport();
  await expect(page.locator('.undo-notice')).toBeHidden();
  await expect(page.locator('.history-actions button').first()).toBeEnabled();
  await panes.last().click();
  await expect(group.locator('.group-toggle')).toHaveAttribute('aria-pressed', 'true');
});

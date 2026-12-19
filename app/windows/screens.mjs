import assert from 'node:assert/strict';
import { launch } from '../macos/tests/session.mjs';
import { file } from '../pro/tools/synthetic-pdf.mjs';
import { pdf } from '../macos/tests/samples.mjs';
import { expect } from '@playwright/test';

await launch(null, async ({ app, page, snap }) => {
  const examples = [
    ['Frau Nora Waldhain wohnt in der Lindenallee 17 in Bozen.', [['PERSON',5,18],['ADDRESS',32,46],['ADDRESS',50,55]]],
    ['La signora Livia Monteverde rappresenta Bosco Chiaro S.r.l.', [['PERSON',11,27],['ORGANIZATION',40,59]]],
    ['Die Firma Felsenlicht GmbH beauftragt il signor Elio Valverde.', [['ORGANIZATION',10,26],['PERSON',48,61]]],
    // Bekannte Lücke der CPU-Referenz: Die englische Firma fehlt.
    ['Ms Helen Ashvale works for Silver Meadow Ltd.', [['PERSON',3,16]]],
  ];
  const workers = page.workers().filter(w => w.url().endsWith('/worker.mjs'));
  assert.equal(workers.length, 1);
  for (const [text, expected] of examples) {
    const actual = await workers[0].evaluate(async text => {
      const previous = self.postMessage;
      let reply;
      self.postMessage = value => { reply = value; };
      try {
        await self.onmessage({ data: { id: -1, kind: 'detect', value: { text, entities: [] } } });
        return reply.result.model.predictions.map(({type, start, end}) => [type, start, end]).sort((a,b) => a[1]-b[1]);
      } finally { self.postMessage = previous; }
    }, text);
    assert.deepEqual(actual, expected);
  }
  console.log('PseudoDoc AI – acht CPU-Referenztreffer in DE, IT, DE/IT und EN stimmen überein.');
  const size = async (width,height) => {
    await app.evaluate(({BrowserWindow},[w,h]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setContentSize(w,h);
    },[width,height]);
    await page.waitForTimeout(300);
  };
  const measure = async (name) => {
    await snap(name);
    const result = await page.evaluate(() => ({
      width:innerWidth, height:innerHeight,
      overflow:[...document.querySelectorAll('.mx-app,.mx-content,.mx-bar,.mx-head,.mx-tools,.mx-settings,.mx-app footer,.mx-app .sidebar,.mx-card')]
        .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el=>el.className),
    }));
    console.log(name, result);
    return result.overflow;
  };
  const problems = [];
  for (const [w,h] of [[1024,710],[1366,768],[1600,900]]) {
    await size(w,h);
    for (const lang of ['de','it','en']) {
      const langChoice = page.locator('.mx-bar select');
      await langChoice.selectOption(lang);
      for (const [i,section] of ['home','projects','library','detection','settings'].entries()) {
        await page.locator('.sidebar nav button').nth(i).click();
        problems.push(...await measure([lang,w,section].join('-')));
      }
      await page.locator('.sidebar nav button').first().click();
      if (!(await page.locator('.mx-row').count())) {
        await file(page,page.locator('.start-main'),[{name:'Prüfung.pdf',mimeType:'application/pdf',buffer:pdf}]);
      } else await page.locator('.mx-file').first().click();
      await page.locator('.mx-paper img').waitFor();
      problems.push(...await measure([lang,w,'editor'].join('-')));
      await page.keyboard.press('Control+f');
      await expect(page.locator('.mx-head')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.locator('.mx-head button').first().click();
    }
  }
  expect(problems).toEqual([]);
});

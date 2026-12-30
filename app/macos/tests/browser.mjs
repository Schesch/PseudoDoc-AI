import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';
import { join } from 'node:path';
import { root } from './samples.mjs';
const require = createRequire(import.meta.url);
export async function inBrowser(run) {
  const esbuild = createRequire(require.resolve('tsx/package.json'))('esbuild');
  const result = await esbuild.build({
    stdin: {
      contents: `
 export * from './src/core';export * from './src/output';export * from './src/exchange';
 export {makePdf,openPdf,pixels} from '../pro/src/pdf';export {plan} from '../pro/src/layout';
 export * from './src/table';export * from '../pro/src/vault';export {emptyProject, hitsFor, indexProject, desktopFindings} from '../pro/src/recognition';`,
      resolveDir: join(root, '..'),
    },
    write: false,
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'fixture',
    target: 'es2022',
    define: { 'process.env.PSEUDODOC_PLATFORM': '"macos"', 'process.env.PSEUDODOC_DESKTOP': '"1"' },
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('https://test.invalid/', (r) =>
      r.fulfill({ body: '<!DOCTYPE html><body></body>', contentType: 'text/html' }),
    );
    await page.goto('https://test.invalid/');
    await page.addScriptTag({ content: result.outputFiles[0].text });
    await run(page);
  } finally {
    await browser.close();
  }
}

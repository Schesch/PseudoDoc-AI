/** Autostart ohne Systemänderungen und isolierte Windows-Einstellungen ohne Dokumentdaten. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { chromium } from '@playwright/test';
import { windows } from '../renderer.mjs';

const here = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const script = readFileSync(join(here, 'explorer.cjs'), 'utf8');
for (const store of [false, true]) {
  const calls = [], mod = {exports:{}};
  let active = false, fault;
  const app = {
    getLoginItemSettings(options) {
      assert(!store && options.name === 'PseudoDoc');
      return {openAtLogin: active};
    },
    setLoginItemSettings(options) {
      assert(!store);
      active = options.openAtLogin;
      calls.push(active);
    },
  };
  const helper = {
    execFile(path, args, options, done) {
      calls.push(args[0]);
      if (fault === 'throw') throw Error('Start');
      if (fault) return done(fault);
      if (args[0] === '--startup-enable') active = true;
      if (args[0] === '--startup-disable') active = false;
      done(active ? null : {code:2});
    },
  };
  vm.runInNewContext(script, {
    module: mod, process: {execPath: 'C:/Test/PseudoDoc.exe', windowsStore:store},
    require: name => name === 'electron' ? {app} : name === 'node:child_process' ? helper : require(name),
  });
  const { loginState } = mod.exports;
  assert.equal(await loginState(), false);
  assert.equal(await loginState(true), true);
  assert.equal(await loginState(), true);
  assert.equal(await loginState(false), false);
  assert.deepEqual(calls,store ? ['--startup-status','--startup-enable','--startup-status','--startup-disable'] : [true,false]);
  if (store) {
    for (fault of [{code:1},{code:'EACCES'},{code:2,killed:true,signal:'SIGTERM'},'throw']) {
      assert.equal(await loginState(), null);
      await assert.rejects(loginState(false));
    }
    fault = {code:2};
    await assert.rejects(loginState(true));
  }
}
console.log('MSI und Store · Status, Änderungen, Sperren, Timeout und Startfehler simuliert');

const esbuild = createRequire(require.resolve('tsx/package.json'))('esbuild');
const result = await esbuild.build({
  stdin: {resolveDir:here, loader:'tsx', contents:`
    import {createRoot} from 'react-dom/client';
    import {Settings} from '../macos/src/Preferences';
    import {defaults,translator} from '../macos/src/core';
    const root = createRoot(document.querySelector('main'));
    window.showSettings = (locale,login,store=true) => root.render(<Settings o={{...defaults(),locale}}
      t={translator(locale)} projects={[]} set={()=>{}} action={()=>{}}
      info={{login,store,notifications:-1,destination:'C:/Test',writable:true,dir:'C:/Test',size:0}}/>);
  `},
  bundle:true, platform:'browser', write:false, jsx:'automatic', format:'iife', target:'es2022',
  plugins:[windows], loader:{'.svg':'dataurl'}, define:{
    'process.env.NODE_ENV':'"production"', 'process.env.PSEUDODOC_PLATFORM':'"windows"',
    'process.env.PSEUDODOC_DESKTOP':'"1"', 'process.env.PSEUDODOC_VERSION':'"Test"',
  },
});
const css = readFileSync(join(here,'.work/app/ui/index.html'),'utf8').match(/<style>([\s\S]*?)<\/style>/)[1];
const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
try {
  const page = await browser.newPage({offline:true});
  await page.setContent('<!doctype html><style>'+css+'</style><div id="root"><div class="mx-app mac-desktop">'+
    '<aside class="sidebar"></aside><div class="mx-body"><div></div><main class="mx-content"></main></div></div></div>');
  await page.addScriptTag({content:result.outputFiles[0].text});
  for (const width of [1024, 1600]) {
    await page.setViewportSize({width,height:900});
    for (const [locale, name, unknown] of [
      ['de','Bei Anmeldung starten','Autostart unbekannt'],
      ['it','Avvia al login','Avvio automatico sconosciuto'],
      ['en','Launch at login','Startup status unknown'],
    ]) {
      for (const status of [true,false,null]) {
        await page.evaluate(([lang,login])=>new Promise(resolve=>{
          window.showSettings(lang,login);
          requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)));
        }),[locale,status]);
        const field=page.getByRole('checkbox',{name:status === null ? unknown : name});
        await field.waitFor({state:'visible', timeout:3000});
        assert.equal(await field.isDisabled(),status === null);
        assert.equal(await field.isChecked(),status === true);
        assert.equal(await page.locator('.mx-settings').evaluate(el=>el.scrollWidth <= el.clientWidth+2),true);
        const card=field.locator('xpath=ancestor::section[1]');
        assert.match(await card.innerText(),/PseudoDoc/);
        const note = page.locator('.mx-note').filter({hasText:/Store/});
        assert.equal(await note.count(), 1);
        assert.doesNotMatch(await page.innerText('body'), /PseudoDoc deinstallieren|Disinstalla PseudoDoc|Uninstall PseudoDoc|Finder/);
        if (status === false) await note.locator('xpath=ancestor::section[1]').screenshot({path:join(here,'.work','storage-'+width+'-'+locale+'.png')});
        if (status !== false) await card.screenshot({path:join(here,'.work','autostart-'+width+'-'+locale+'-'+status+'.png')});
      }
      await page.evaluate(lang => window.showSettings(lang, false, false), locale);
      await page.locator('.mx-note').filter({hasText:/MSI/}).waitFor({state:'visible', timeout:3000});
      console.log(locale,width,'aktiv, aus, unbekannt');
    }
  }
} finally { await browser.close(); }

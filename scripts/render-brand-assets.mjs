/** OG-Bilder (DE/IT/EN) und Favicons aus dem bereitgestellten PseudoDoc-Logo und lokalen Schriften.
 *  Aufruf: node scripts/render-brand-assets.mjs (lokales Playwright-Chromium, keine Netzwerkanfragen). */
import {chromium} from '@playwright/test';
import {access,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,'..'),out=resolve(root,'public/brand');
const ink='#161923',lime='#D9F28A';
const font=async(name,file)=>`@font-face{font-family:"${name}";font-weight:200 900;src:url(data:font/woff2;base64,${(await readFile(require.resolve(`@fontsource-variable/${file}`))).toString('base64')}) format("woff2")}`;
const fonts=(await font('Hubot Sans','hubot-sans/files/hubot-sans-latin-wght-normal.woff2'))+(await font('Mona Sans','mona-sans/files/mona-sans-latin-wght-normal.woff2'));
// Vorschau beim Teilen eines öffentlichen Links.
const og={de:['Big Tech sammelt Daten.','PseudoDoc verschleiert sie.','Vertrauliche Dokumente für KI vorbereiten.'],it:['Le Big Tech raccolgono dati.','PseudoDoc li oscura.','Preparare documenti riservati per l’IA.'],en:['Big Tech collects data.','PseudoDoc masks it.','Prepare confidential documents for AI.']};
const page=(body,w,h)=>`<!doctype html><meta charset="utf-8"><style>${fonts}*{margin:0;box-sizing:border-box}body{width:${w}px;height:${h}px;background:${ink};color:#fff;font-family:"Mona Sans";overflow:hidden}</style>${body}`;
const symbol=(await readFile(resolve(root,'src/brand/pseudodoc-logo.svg'),'utf8')).trim();
// Das Original behält seine eigene viewBox. Im hellen Tab erscheint nur das Zeichen.
const plate='<rect width="100%" height="100%" rx="12%" fill="#F4F5F3"/>';
const withBackdrop=backdrop=>symbol.replace(/<svg\b[^>]*>/,rootTag=>rootTag+'<title>PseudoDoc</title>'+backdrop)+'\n';
const favicon=withBackdrop('<style>@media(prefers-color-scheme:light){.tab-backdrop{display:none}}</style>'+plate.replace('<rect ', '<rect class="tab-backdrop" '));
const iconUrl='data:image/svg+xml;base64,'+Buffer.from(withBackdrop(plate)).toString('base64');
const tabIcon=resolve(root,'src/brand/tab-icon.png');
const legacyIcon=resolve(root,'public/favicon.ico');
// Bei unverändertem Logo braucht ein normaler Build keinen installierten Browser.
if(process.argv.includes('--if-needed')&&await readFile(resolve(out,'favicon.svg'),'utf8').catch(()=>'')===favicon){
 const files=[tabIcon,legacyIcon,...['apple-touch-icon','icon-192','icon-512','favicon-16','favicon-32','og-de','og-it','og-en'].map(n=>resolve(out,n+'.png'))];
 if(await Promise.all(files.map(f=>access(f).then(()=>true,()=>false))).then(found=>found.every(Boolean)))process.exit(0);
}
const browser=await chromium.launch();
try{
 const tab=await browser.newPage({deviceScaleFactor:1});
 await tab.route('**/*',route=>route.request().url().startsWith('data:')||route.request().url()==='about:blank'?route.continue():route.abort());
 for(const [lang,[a,b,claim]] of Object.entries(og)){
  await tab.setViewportSize({width:1200,height:630});
  await tab.setContent(page(`<div style="padding:64px 72px;height:100%;display:flex;flex-direction:column"><div style="display:grid;justify-items:center;align-self:flex-start;gap:6px;font:800 28px/1 'Hubot Sans';letter-spacing:-.03em"><img src="${iconUrl}" width="66" height="66" alt="">PseudoDoc</div><h1 style="margin-top:auto;font:700 66px/1.16 'Hubot Sans';letter-spacing:-.02em">${a}<br><span style="color:${lime}">${b}</span></h1><p style="margin-top:36px;font:600 26px/1.3 'Mona Sans';color:#E3E6ED;display:flex;gap:14px;align-items:center"><span style="width:12px;height:12px;border-radius:50%;background:${lime}"></span>${claim}</p></div><div style="position:absolute;right:72px;top:72px;display:grid;gap:12px;width:210px">${[180,120,210,90].map((w,i)=>`<i style="display:block;height:16px;width:${w}px;border-radius:4px;background:${i%2?'#343A4A':'#000'};box-shadow:${i%2?'none':'0 0 0 1px #343A4A'}"></i>`).join('')}</div>`,1200,630));
  await tab.evaluate(()=>document.fonts.ready);
  await tab.locator('img').evaluate(img=>img.decode());
  await tab.screenshot({path:resolve(out,`og-${lang}.png`)});
 }
 if(!process.argv.includes('--og-only'))for(const [name,size] of [['apple-touch-icon',180],['icon-192',192],['icon-512',512],['favicon-16',16],['favicon-32',32]]){
  await tab.setViewportSize({width:size,height:size});
  await tab.setContent(`<!doctype html><style>*{margin:0}body{background:transparent}</style><img src="${iconUrl}" width="${size}" height="${size}">`);
  await tab.locator('img').evaluate(img=>img.decode());
  const png=await tab.screenshot({path:resolve(out,`${name}.png`),omitBackground:true});
  if(name==='favicon-32'){
   await writeFile(tabIcon,png);
   // Auch Browser, die direkt /favicon.ico anfordern, bekommen dieselben Bilddaten.
   const header=Buffer.from([0,0,1,0,1,0,32,32,0,0,1,0,32,0,0,0,0,0,22,0,0,0]);
   header.writeUInt32LE(png.length,14);
   await writeFile(legacyIcon,Buffer.concat([header,png]));
  }
 }
 if(!process.argv.includes('--og-only'))await writeFile(resolve(out,'favicon.svg'),favicon);
 console.log('PseudoDoc-Markenassets erzeugt.');
}finally{await browser.close();}

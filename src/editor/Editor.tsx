import {OCR_CACHE,OCR_ASSETS} from '../ocr/client';
import {WASM_CACHE} from './offline-setup';
import {offlineWasmAssets} from './offline-wasm-assets';
import {PrepareDialog} from './PrepareDialog';
import {SampleTasks} from './SampleTasks';
import {sampleText} from '../i18n/sample';
import {cachedModelSetup} from '../detect/model-assets';
import {searchHits} from './text-search';
import {findingsText} from '../i18n/findings';
import {uxText} from '../i18n/ux';
import {sectionImages,type PixelImage} from '../docx/types';
import type {DecisionItem} from './decisions';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,Download,FileText,PanelRightClose,PanelRightOpen,Redo2,Search,ShieldCheck,Undo2,X} from 'lucide-react';
import {BrandLockup} from '../brand/BrandLockup';
// Beim Drehen des Geräts auch nach Dateiannahme keine Bildanfrage auslösen.
import light from '../brand/pseudodoc-logo.svg?inline';
import dark from '../brand/pseudodoc-logo-on-dark.svg?inline';
import symbol from '../brand/pseudodoc-symbol.svg?inline';
import {brand,contactUrl} from '../brand/config';
import {editorText,readLocale,locales,type Locale} from '../i18n/editor';
import {useSession} from './use-session';
import {areaLabel} from './word-sections';
import {WordViewer} from './WordViewer';
import {wordText,commonDocumentText} from '../i18n/docx';
import {Findings,type Reveal} from './Findings';
import {decisions,decisionCounts} from './decisions';
import {decisionText} from '../i18n/decisions';
import {businessText} from '../i18n/business';
import {extractCopy} from '../i18n/extract';
import {PdfViewer} from './PdfViewer';
import {effectiveChoice} from '../graphics/review';
import {canExport,exportBlockers,hasUnexportedWork,type Action} from './state';
import './editor.css';
import './workspace.css';
const icon={size:16,strokeWidth:1.75,'aria-hidden':true} as const;
export function Editor() {
 const [locale,setLocale]=useState<Locale>(()=>readLocale(new URLSearchParams(location.search).get('lang')));
 const s=useSession(),{state}=s,word=wordText[locale],t={...editorText[locale],...commonDocumentText(locale),...businessText[locale],...(state.kind==='docx'?{page:word.section,unseenPages:word.unseenPages,export:word.export,result:word.result,reportPages:word.reportPages,pagesReviewed:word.pagesReviewed}: {})};
 const [cached,setCached]=useState({sample:false,own:false}),[sampleFormat,setSampleFormat]=useState<'pdf'|'docx'>('pdf');
 useEffect(()=>{
  let current=true;
  void (async()=>{
   const [model,ocr,wasm]=await Promise.all([cachedModelSetup(),caches.open(OCR_CACHE),caches.open(WASM_CACHE)]);
   const resources=await Promise.all([...OCR_ASSETS.map(a=>ocr.match(a.url)),...offlineWasmAssets.map(a=>wasm.match(a.url))]);
   const base='/samples/kanzlei-brief-'+locale+'.'+sampleFormat;
   const toolsReady=resources.every(Boolean),sample=toolsReady&&!!(await caches.match(base))&&!!(await caches.match(base+'.json'));
   if(current)setCached({sample,own:toolsReady&&!!model?.models.includes('gliner-2.5')});
  })().catch(()=>{});
  return ()=>{current=false;};
 },[locale,sampleFormat,s.setupMode]);
 const st=sampleText[locale];
 const [toast,setToast]=useState(false);
 const dispatch=(action:Action)=>{s.dispatch(action);if(['decide','toggle','reclassify','batch','decideTypes','addHits','addBox','addBoxes','removeBox','graphic'].includes(action.type))setToast(true);else if(['undo','reset'].includes(action.type))setToast(false);};
 const [reveal,setReveal]=useState<Reveal|null>(null),[documentReveal,setDocumentReveal]=useState(0);
 const d=decisionText[locale];
 const [pane,setPane]=useState<'document'|'findings'>('findings');
 const [panel,setPanel]=useState(true),[width,setWidth]=useState<number|null>(null),drag=useRef<{x:number;width:number}|null>(null);
 const grid=useRef<HTMLDivElement>(null),[dragging,setDragging]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null),file=useRef<HTMLInputElement>(null);
 const x=extractCopy[locale],bad=state.pageSupport.filter(p=>!p.analysable);
 const open=(state.status==='ready'||state.status==='exporting')&&!state.report?.delivered,active=open||state.status==='analysing',disabled=state.status==='exporting';
 useEffect(()=>{document.documentElement.lang=locale;},[locale]);
 useEffect(()=>{heading.current?.focus({preventScroll:true});if(!active){setPane('findings');setReveal(null);setToast(false);}},[state.status,active]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(active&&hasUnexportedWork(state)){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[active,state]);
 useEffect(()=>{
  const hasFiles=(e:DragEvent)=>Array.from(e.dataTransfer?.types??[]).includes('Files');
  const over=(e:DragEvent)=>{if(hasFiles(e)){e.preventDefault();setDragging(true);}};
  const leave=(e:DragEvent)=>{if(!e.relatedTarget)setDragging(false);};
  const drop=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();setDragging(false);
   void s.open(Array.from(e.dataTransfer?.files??[]));
  };
  window.addEventListener('dragover',over);window.addEventListener('dragleave',leave);window.addEventListener('drop',drop);
  return ()=>{window.removeEventListener('dragover',over);window.removeEventListener('dragleave',leave);window.removeEventListener('drop',drop);};
 },[s.open]);
 useEffect(()=>{const toggle=(e:KeyboardEvent)=>{const target=e.target as HTMLElement;if(e.key.toLowerCase()!=='e'||e.ctrlKey||e.altKey||e.metaKey||target.closest('input,textarea,select,[contenteditable="true"],dialog,[role="dialog"]')||!open||disabled)return;e.preventDefault();dispatch({type:'view',view:state.view==='result'?'marks':'result'});};window.addEventListener('keydown',toggle);return()=>window.removeEventListener('keydown',toggle);},[open,disabled,state.view]);
 const end=()=>{if(active&&hasUnexportedWork(state)&&!confirm(t.discard))return false;s.close();return true;};
 const contact=()=>{if(end())location.assign(contactUrl(locale));};
 const gridWidth=()=>grid.current?.getBoundingClientRect().width??innerWidth;
 const liveWidth=()=>width??gridWidth()*.3;
 const clamp=(next:number)=>Math.round(Math.min(gridWidth()*.55,Math.max(260,next)));
 const focusSearch=()=>{setPane('findings');setPanel(true);requestAnimationFrame(()=>document.getElementById('manual-search')?.focus());};
 const addSearch=(query:string)=>searchHits(query,state,s.doc.current,s.word.current);
 const textAt=(page:number)=>s.doc.current?.pageText(page)??s.word.current?.sections[page]?.text??'';
 const place=(page:number)=>s.word.current?areaLabel(s.word.current.sections[page]!,s.word.current.sections,locale):t.page+' '+(page+1);
 const items=useMemo(()=>decisions(state,s.doc.current,s.word.current),[state.hits,state.boxes,state.graphicChoices,state.pageSupport,s.doc.current,s.word.current]);
 const locate=(id:string)=>{dispatch({type:'select',id});setPanel(true);setReveal(old=>({id,serial:(old?.serial??0)+1}));};
 const locateFromDocument=(id:string)=>{setPane('document');dispatch({type:'select',id});setPanel(true);setReveal(old=>({id,serial:(old?.serial??0)+1,stayInDocument:true}));};
 const locateInDocument=(id:string)=>{
  setPane('document');
  const mobile=matchMedia('(max-width:900px)').matches;
  if(mobile)setToast(false);
  // Die Ergebnisansicht enthält für sichtbare Angaben keine Sprungmarke.
  if(state.view==='original'||(state.view==='result'&&mobile)){
   dispatch({type:'view',view:'marks'});
  }
  dispatch({type:'select',id});
  setDocumentReveal(n=>n+1);
 };
 const graphicPreview=(r:DecisionItem):PixelImage|null=>{
  if(s.word.current)return sectionImages(s.word.current.sections[r.page]!).find(im=>im.id===r.region?.imageId)??null;
  const f=s.doc.current?.renderPixels?.(r.page,.5);if(!f||!r.region)return null;
  const b=r.region.box,x=Math.max(0,Math.floor(b.x0*.5)),y=Math.max(0,Math.floor(b.y0*.5)),width=Math.min(f.width-x,Math.ceil(b.x1*.5)-x),height=Math.min(f.height-y,Math.ceil(b.y1*.5)-y),rgba=new Uint8Array(width*height*4).fill(255);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++)rgba.set(f.rgb.subarray(((y+j)*f.width+x+i)*3,((y+j)*f.width+x+i)*3+3),(j*width+i)*4);
  return {width,height,rgba};
 };
 const counts=open?decisionCounts(items,state,s.word.current):{redacted:0,visible:0};
 const blockers=exportBlockers(state);
 const previous=state.past.at(-1);
 const kept=useMemo(()=>{
  if(!previous||!toast)return 0;
  const activeIds=new Set(previous.hits.filter(h=>h.accepted).map(h=>h.id));
  const hitCount=state.hits.filter(h=>!h.accepted&&activeIds.has(h.id)).length;
  return hitCount+state.pageSupport.flatMap(p=>p.graphics??[]).filter(r=>state.graphicChoices[r.id]?.mode==='keep'&&effectiveChoice(r,previous.graphicChoices)?.mode!=='keep').length;
 },[previous,toast,state.hits,state.pageSupport,state.graphicChoices]);
 const f=findingsText[locale];
 if(state.report?.delivered)return <main className="export-done"><h1 ref={heading} tabIndex={-1}>{f.saved}</h1><button className="button primary" onClick={s.close}>{state.sample?st.own:f.next}<ArrowUpRight {...icon}/></button></main>;

 return <><header className="editor-header"><button className="brand-link" onClick={()=>{if(end())location.assign(`/${locale}/`);}} aria-label={t.home}><BrandLockup compactBelow={640} darkRail={open} assets={{light,dark,symbol}}/></button>
 {open&&<div className="session-tools">
  <button aria-controls="findings-panel" aria-expanded={panel} onClick={()=>setPanel(!panel)}><PanelRightOpen {...icon}/>{t.hits}</button>
  <button disabled={disabled} onClick={focusSearch}><Search {...icon}/>{t.searchLabel}</button>
  <p><ShieldCheck {...icon}/>{t.local}</p>
 </div>}
 <div className="header-actions"><select aria-label="Language / Sprache / Lingua" value={locale} onChange={e=>setLocale(readLocale(e.target.value))}>{locales.map(l=><option key={l} value={l}>{l.toUpperCase()}</option>)}</select>{active&&<button className="quiet close-document" aria-label={t.close} onClick={end}><span>{t.close}</span><X {...icon}/></button>}</div></header>

 {s.error&&<div className="error-banner" role="alert">{s.failedPage!==null&&s.error==='exportError'?t.page+' '+(s.failedPage+1)+': ':''}{s.error==='sampleError'?st.error:t[s.error as keyof typeof t]??t.analysisError} {s.error==='exportError'&&x[s.checkReason]}</div>}
 {!active&&<main className="setup-screen"><div className="setup-copy"><p className="eyebrow">{word.format}</p><h1 ref={heading} tabIndex={-1}>{t.title}</h1><p className="intro">{t.intro}</p><p className="privacy-line"><ShieldCheck {...icon}/>{x.local}</p></div>
 <div className="start-paths"><section className={'setup-card sample-start'+(new URLSearchParams(location.search).has('beispiel')?' highlighted':'')}><span className="icon-tile accent"><FileText {...icon} size={22}/></span><h2>{st.start}</h2><p>{st.body}</p><label>{st.format}<select data-testid="sample-format" value={sampleFormat} disabled={s.setupMode!==null} onChange={e=>setSampleFormat(e.target.value as 'pdf'|'docx')}><option value="pdf">PDF</option><option value="docx">Word</option></select></label>{!cached.sample&&<p className="setup-size" data-testid="sample-size">{st.size.replace('{n}',document.documentElement.dataset.sampleMb??'50')}</p>}<button className="button primary" data-testid="sample-start" disabled={s.setupMode!==null} onClick={()=>void s.openSample(locale,sampleFormat)}>{st.launch}<ArrowUpRight {...icon}/></button></section>
 <section className="setup-card own-start"><span className="icon-tile accent"><Download {...icon} size={22}/></span><h2>{st.own}</h2><p>{st.browser}</p><p>{t.limits}</p>{s.canChooseFile?<div className={'drop-zone'+(dragging?' drag-over':'')}><p>{dragging?t.dropNow:t.intakeBody}</p><input ref={file} type="file" accept=".pdf,.docx" data-testid="file-input" aria-label={t.choose} onChange={e=>{void s.open(Array.from(e.target.files??[]));e.target.value='';}}/><button className="button primary" onClick={()=>file.current?.click()}>{t.choose}<ArrowUpRight {...icon}/></button></div>:<>{!cached.own&&<p>{x.setup}</p>}{!cached.own&&<p className="setup-size" data-testid="own-size">{x.size.replace('{n}',document.documentElement.dataset.setupMb??'627')}</p>}<button className="button primary" data-testid="setup-start" disabled={s.setupMode!==null} onClick={()=>void s.prepare()}>{state.nerError==='runtimeLost'?t.restartTools:cached.own?st.warm:t.setup}<Download {...icon}/></button><a href={`/${locale}/licenses/`}>{t.source}<ArrowUpRight {...icon} size={14}/></a></>}</section></div>
 {s.setup&&<section className="setup-progress"><p role="status" className="setup-status">{t[s.setup.stage]} {s.setup.stage==='model'||s.setup.stage==='ocr'?`${Math.floor(s.setup.fraction*100)}%`:''}</p><progress max={1} value={s.setup.fraction}/><button className="button" onClick={s.close}>{t.cancel}</button></section>}
 </main>}
 {state.status==='analysing'&&<main className="analysis-screen"><h1 ref={heading} tabIndex={-1}>{t.analysisTitle}</h1><div className="detect-motion" aria-hidden="true"><span/><span/><span/><span/></div><p role="status">{t[s.progress.stage as keyof typeof t]} {s.progress.page>0&&`${state.kind==='pdf'?t.page+' ':''}${s.progress.page} / ${s.progress.total}`}</p>{s.progress.eta&&<p className="eta" role="status">{x.eta} {s.progress.eta>=60?s.progress.eta/60:s.progress.eta} {s.progress.eta>=60?x.minutes:x.seconds}</p>}{s.progress.total>0&&<progress max={s.progress.total} value={s.progress.page}/>}<button className="button" onClick={s.close}>{t.cancel}</button></main>}
 {open&&(s.doc.current||s.word.current)&&<main className="workspace" data-sample={state.sample?'true':undefined}><div className="workspace-top">
  <div className="document-heading"><FileText {...icon} aria-hidden="true"/><h1 ref={heading} tabIndex={-1} title={state.fileName??undefined}>{state.fileName}</h1>
   <div className="history-actions"><button aria-label={t.undo} disabled={!state.past.length||disabled} onClick={()=>dispatch({type:'undo'})}><Undo2 {...icon}/><span>{t.undo}</span></button><button aria-label={t.redo} disabled={!state.future.length||disabled} onClick={()=>dispatch({type:'redo'})}><Redo2 {...icon}/><span>{t.redo}</span></button></div>
  </div>
  <div className="export-controls"><PrepareDialog state={state} textAt={textAt} pdf={s.doc.current} locale={locale}/><button className="button primary" data-testid="export" disabled={disabled||!canExport(state)} onClick={()=>void s.download()}>{disabled?t.checking:state.sample?st.download:editorText[locale].export}<Download {...icon}/></button></div>
  <button className="panel-toggle" aria-label={panel?t.hidePanel:t.showPanel} aria-expanded={panel} aria-controls="findings-panel" onClick={()=>setPanel(!panel)}>{panel?<PanelRightClose {...icon}/>:<PanelRightOpen {...icon}/>}<span>{panel?t.hidePanel:t.showPanel}</span></button>
  <div className="mobile-panes segmented" role="group" aria-label={t.document+' / '+t.hits}>
   <button aria-pressed={pane==='document'} onClick={()=>setPane('document')}>{t.document}</button>
   <button aria-pressed={pane==='findings'} aria-controls="findings-panel" onClick={()=>setPane('findings')}>{t.hits} ({items.length})</button>
  </div>
  {blockers.length>0&&<div className="export-blocker" role="status">{s.doc.current&&bad.length?bad.map(p=><span key={p.page}>{t.page} {p.page+1} | {p.annotation?t.annotation:p.ocr?.reason==='text-layer-mismatch'?x.mismatch:p.ocr?.reason==='low-confidence'?x.low:p.ocr?.reason==='geometry'?t.pdfGeometry:x.generic}</span>):blockers.map(b=>b==='unresolvedGraphics'?d.unknown:t[b==='model'?'modelBlock':b]).join(' | ')}</div>}
 </div>
 <div ref={grid} data-pane={pane} className={`editor-grid ${panel?'':'collapsed'}`} style={{'--findings-width':width===null?'30%':width+'px'} as React.CSSProperties}>{s.word.current?<WordViewer doc={s.word.current} state={state} dispatch={dispatch} locale={locale} disabled={disabled} onSearch={focusSearch} onLocate={locateFromDocument} reveal={documentReveal}/>:<PdfViewer doc={s.doc.current!} items={items} state={state} dispatch={dispatch} locale={locale} disabled={disabled} onSearch={focusSearch} onLocate={locateFromDocument} reveal={documentReveal}/>}
 {panel&&<div className="resize-handle" role="separator" aria-orientation="vertical" aria-label={t.resizePanel} aria-controls="findings-panel" aria-valuemin={260} aria-valuemax={Math.round(gridWidth()*.55)} aria-valuenow={Math.round(liveWidth())} tabIndex={0} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,width:liveWidth()};}} onPointerMove={e=>{if(drag.current)setWidth(clamp(drag.current.width+drag.current.x-e.clientX));}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const delta=e.key==='ArrowLeft'?16:-16;setWidth(old=>clamp((old??liveWidth())+delta));}}}/>}
 <Findings items={items} state={state} dispatch={dispatch} locale={locale} disabled={disabled} preview={graphicPreview} counts={counts} textAt={textAt} place={place} onSearch={addSearch} reveal={reveal} onLocate={locateInDocument} open={panel}>{state.sample&&<SampleTasks state={state} items={items} locale={locale} locate={locate} result={()=>{setPane('document');dispatch({type:'view',view:'result'});}} own={()=>s.close()} download={()=>void s.download()} disabled={disabled}/>}</Findings></div>
 {toast&&<div className="undo-notice" role="status">{kept===1?f.keptOne:kept?f.kept.replace('{n}',String(kept)):f.changed} | <button disabled={disabled||!state.past.length} onClick={()=>dispatch({type:'undo'})}>{t.undo}</button><button aria-label={t.cancel} onClick={()=>setToast(false)}><X size={16}/></button></div>}
 </main>}
 {!active&&<footer className="editor-footer"><span>© {brand.name} / Dr. {brand.provider}</span>{!active&&<button className="quiet" onClick={contact}>{t.contact}<ArrowUpRight {...icon}/></button>}</footer>}</>;
}

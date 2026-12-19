import {loadSample,preparedPdf} from './sample';
import type {Locale} from '../i18n/editor';
import {checkedWordHits,checkedPdfHits,checkPdfPositions,wordParts,type LocatedPart} from './detected-hits';
import {secondsLeft} from './time-left';
import {downloadName} from '../export/download-name';
import {wordImageAnalysis} from '../ocr/word-images';
import type {PageSupport} from '../pdf/page-support';
import {PdfCheckError,type CheckReason} from '../export/verify';
import {useEffect,useReducer,useRef,useState} from 'react';
import {initialState,reducer,canExport} from './state';
import {MuPdfEngine} from '../pdf/mupdf-engine';
import type {PdfDocument} from '../pdf/engine';
import {checkPdf,checkPageResources,IntakeError} from '../pdf/intake';
import {prepareOcrDocument} from '../ocr/document';
import {detectAll} from '../detect/pipeline';
import {prepareRuntime,type Runtime,type SetupStage} from '../runtime/prepare';
import {lockNetwork} from '../runtime/network-lock';
import {sectionImages} from '../docx/types';
import {checkDocumentSelection} from '../docx/intake';
import {DocxError,type WordDocument} from '../docx/types';
import {validateMarks} from '../docx/write';
import {exportDocx} from '../export/export-docx';
import {exportPdf} from '../export/export-pdf';
export function useSession() {
 const [state,dispatch]=useReducer(reducer,initialState);
 const [setupMode,setSetupMode]=useState<'own'|'sample'|null>(null);
 const [setup,setSetup]=useState<{stage:SetupStage;fraction:number}|null>(null);
 const [progress,setProgress]=useState({stage:'read',page:0,total:0,eta:null as number|null});
 const [error,setError]=useState<string|null>(null);

 const [checkReason,setCheckReason]=useState<CheckReason>('checkUnknown');
 const [failedPage,setFailedPage]=useState<number|null>(null);
 const doc=useRef<PdfDocument|null>(null),runtime=useRef<Runtime|null>(null),word=useRef<WordDocument|null>(null);
 const abort=useRef<AbortController|null>(null),generation=useRef(0),busy=useRef(false);
 const unlock=useRef<(()=>void)|null>(null);
 function releaseRuntime(){
  const old=runtime.current;
  runtime.current=null;
  old?.destroy();
 }
 function needsSetup(){
  releaseRuntime();
  dispatch({type:'ner',status:'failed',error:'runtimeLost'});
  setError('runtimeLost');
 }
 useEffect(()=>{return ()=>{generation.current++;releaseRuntime();abort.current?.abort();doc.current?.destroy();unlock.current?.();};},[]);
 const close=()=>{
  generation.current++;abort.current?.abort();abort.current=null;
  setCheckReason('checkUnknown');setFailedPage(null);doc.current?.destroy();doc.current=null;word.current=null;runtime.current?.docx.clear();unlock.current?.();unlock.current=null;busy.current=false;
  if(!runtime.current?.ner||runtime.current.unavailable.aborted){releaseRuntime();dispatch({type:'ner',status:'off'});}
  dispatch({type:'reset'});setError(null);setSetup(null);setSetupMode(null);
 };
 async function prepare() {
  if(busy.current||doc.current||word.current) return;busy.current=true;setError(null);setSetupMode('own');
  const version=++generation.current;abort.current?.abort();const controller=new AbortController();abort.current=controller;
  dispatch({type:'ner',status:'loading'});
  try {
   releaseRuntime();
   const ready=await prepareRuntime(controller.signal,(stage,fraction)=>{if(generation.current===version)setSetup({stage,fraction});});
   if(generation.current!==version){ready.destroy();return;}
   runtime.current=ready;
   if(ready.unavailable.aborted){needsSetup();return;}
   ready.unavailable.addEventListener('abort',()=>{
    if(runtime.current===ready&&!busy.current&&!doc.current&&!word.current)needsSetup();
   },{once:true});
   dispatch({type:'ner',status:'ready'});
  } catch(error) {if(generation.current===version){setError(error instanceof Error&&error.name==='AppUpdatePending'?'updatePending':'setupError');dispatch({type:'ner',status:'failed'});}}
  finally {if(generation.current===version){busy.current=false;setSetup(null);setSetupMode(null);}}
 }
 async function openSample(locale:Locale,format:'pdf'|'docx') {
  if(busy.current||doc.current||word.current)return;
  busy.current=true;setSetupMode('sample');setError(null);
  const version=++generation.current,controller=new AbortController();abort.current?.abort();abort.current=controller;
  const current=()=>generation.current===version&&!controller.signal.aborted;let pending:PdfDocument|null=null;
  try {
   releaseRuntime();dispatch({type:'ner',status:'off'});
   const ready=await prepareRuntime(controller.signal,(stage,fraction)=>{if(current())setSetup({stage,fraction});},true);
   if(!current()){ready.destroy();return;}runtime.current=ready;
   const {bytes,data,proof}=await loadSample(locale,format,controller.signal);if(!current())return;
   ready.unavailable.throwIfAborted();
   // Erst jetzt beginnt die Dokument-Sitzung. Alle App-Ressourcen sind bereits lokal.
   unlock.current=lockNetwork();dispatch({type:'analysing',fileName:proof.file,kind:format});
   if(format==='docx'){
    const document=await ready.docx.open(bytes,controller.signal);
    if(document.sections.length!==data.texts.length||document.sections.some((section,i)=>section.text!==data.texts[i]))throw Error('sample-analysis');
    validateMarks(document,data.hits.map(h=>({section:h.page,start:h.span.start,end:h.span.end,text:h.span.text})));
    if(!current())return;word.current=document;
   }else{
    checkPdf(bytes);pending=new MuPdfEngine().open(bytes);checkPageResources(pending);pending=preparedPdf(pending,data);
    if(checkPdfPositions(pending,data.pageSupport,data.hits).unlocated.size)throw Error('sample-geometry');
    if(!current())return;doc.current=pending;pending=null;
   }
   dispatch({type:'analysed',pageCount:data.texts.length,pageSupport:data.pageSupport,hits:data.hits,documentText:'',sample:proof});
  }catch(e){if(current()){close();setError(e instanceof Error&&e.name==='AppUpdatePending'?'updatePending':'sampleError');}}
  finally{pending?.destroy();if(generation.current===version){busy.current=false;setSetup(null);setSetupMode(null);}}
 }
 async function open(files:File[]) {
  if(doc.current||word.current||state.status!=='idle'){setError('busyDrop');return;}
  if(busy.current||state.nerStatus!=='ready'){
   setError(state.nerError==='runtimeLost'?'runtimeLost':'prepareDrop');return;
  }
  const ready=runtime.current;
  if(!ready?.ner||ready.unavailable.aborted){needsSetup();return;}
  setError(null);
  let kind:'pdf'|'docx';
  try {kind=checkDocumentSelection(files);}
  catch(e){setError(e instanceof IntakeError||e instanceof DocxError?e.code:'docxInvalid');return;}
  const version=++generation.current; const controller=new AbortController();abort.current=controller;
  const current=()=>generation.current===version&&!controller.signal.aborted;
  const times:number[]=[];let last=performance.now(),eta:number|null=null;
  const tick=(done:number,total:number)=>{const now=performance.now();times.push(now-last);last=now;eta=secondsLeft(times,total-done);};
  const recognizer=ready.ner;busy.current=true;unlock.current=lockNetwork();
  dispatch({type:'analysing',fileName:files[0]!.name,kind});setProgress({stage:'read',page:0,total:0,eta:null as number|null});
  let pending:PdfDocument|null=null;
  try {
   const bytes=new Uint8Array(await files[0]!.arrayBuffer()); if(!current())return;
   if(kind==='docx') {
    const document=await ready.docx.open(bytes,controller.signal),parts:LocatedPart[]=[],support:PageSupport[]=[];
    const examine=wordImageAnalysis(ready.ocr,text=>detectAll(text,{recognizers:[recognizer],signal:controller.signal}),controller.signal);
    for(let page=0;page<document.sections.length;page++){
     const section=document.sections[page]!;if(page===0)last=performance.now();setProgress({stage:'ner',page:page+1,total:document.sections.length,eta});
     for(const block of section.blocks){
      if(!block.text.trim())continue;
      const spans=await detectAll(block.text,{recognizers:[recognizer],signal:controller.signal});
      parts.push(...wordParts(page,block,spans));
     }
     const graphics:NonNullable<PageSupport['graphics']>=[];
     for(const im of sectionImages(section)){setProgress({stage:'ocr',page:page+1,total:document.sections.length,eta});graphics.push(...await examine(im));}
     support.push({page,searchable:true,characters:section.text.length,imageCoverage:0,analysable:true,graphics});
     tick(page+1,document.sections.length);await new Promise(resolve=>setTimeout(resolve,0));controller.signal.throwIfAborted();
    }
    if(!current())return;
    const hits=checkedWordHits(document,parts);word.current=document;
    dispatch({type:'analysed',pageCount:document.sections.length,pageSupport:support,hits,documentText:''});
    return;
   }
   checkPdf(bytes);pending=new MuPdfEngine().open(bytes);checkPageResources(pending);
   const total=pending.pageCount(),parts:LocatedPart[]=[];
   last=performance.now();const prepared=await prepareOcrDocument(pending,ready.ocr,controller.signal,{
    onPage:page=>setProgress({stage:'ocr',page:page+1,total,eta:null}),
    ready:async(document,status,signal)=>{
     setProgress({stage:'ner',page:status.page+1,total,eta});
     const text=document.pageText(status.page);
     const spans=await detectAll(text,{recognizers:[recognizer],signal});
     parts.push({page:status.page,offset:0,text,spans,ocr:status.raster});
     tick(status.page+1,total);await new Promise(resolve=>setTimeout(resolve,0));signal.throwIfAborted();
    }
   });
   pending=prepared.doc;if(!current())return;
   const {hits,unlocated}=checkedPdfHits(pending,prepared.support,parts);
   doc.current=pending;pending=null;
   dispatch({type:'analysed',pageCount:total,pageSupport:prepared.support.map(p=>unlocated.has(p.page)?{...p,analysable:false,ocr:{confidence:p.ocr?.confidence??0,uncoveredPixels:p.ocr?.uncoveredPixels??0,reason:'geometry'}}:p),hits,documentText:''});
  } catch(e) {
   if(current()) {close();setError(e instanceof IntakeError||e instanceof DocxError?e.code:'analysisError');}
  } finally {pending?.destroy();if(generation.current===version)busy.current=false;}
 }
 async function download() {
  if(busy.current||(!doc.current&&!word.current)||!runtime.current||state.status!=='ready'||!canExport(state))return;
  busy.current=true;setError(null);setFailedPage(null);const version=generation.current;
  const snapshot=state;dispatch({type:'exporting'});
  try {
   const result=word.current?await exportDocx(word.current,snapshot,runtime.current.docx,abort.current!.signal):await exportPdf(doc.current!,snapshot,runtime.current.pdf,runtime.current.ocr,abort.current!.signal);
   if(generation.current!==version)return;
   const blob=new Blob([result.bytes as Uint8Array<ArrayBuffer>],{type:state.kind==='docx'?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/pdf'}),url=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=url;a.download=downloadName(state.fileName??'document',state.kind);a.click();setTimeout(()=>URL.revokeObjectURL(url),0);
   dispatch({type:'report',report:{fileName:a.download,redactionCount:result.redactionCount,appliedHits:result.appliedHits,leftovers:[],delivered:true,reviewLevel:'secure',unsupportedPages:[],mode:'redact',notes:[]}});
  } catch(e) {if(generation.current===version){
   if(state.kind==='pdf'){if(generation.current!==version)return;setFailedPage(e instanceof PdfCheckError?e.page:null);setCheckReason(e instanceof PdfCheckError?e.reason:'checkUnknown');}
   setError(state.kind==='docx'?(e instanceof DocxError&&['docxImageMemory','docxResources'].includes(e.code)?e.code:'docxVerify'):'exportError');dispatch({type:'report',report:{fileName:'',redactionCount:0,appliedHits:0,leftovers:[],delivered:false,reviewLevel:'secure',unsupportedPages:[],mode:'redact',notes:[]}});}}
  finally {if(generation.current===version)busy.current=false;}
 }
 const canChooseFile=state.nerStatus==='ready'&&!!runtime.current?.ner&&!runtime.current.unavailable.aborted;
 return {state,dispatch,doc,word,canChooseFile,setupMode,openSample,checkReason,failedPage,setup,progress,error,prepare,open,close,download};
}

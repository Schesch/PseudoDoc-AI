import packageInfo from '../../package.json';
import models from '../../scripts/browser-models.json';
import manifest from '../generated/sample-manifest.json';
import type {Locale} from '../i18n/editor';
import type {Hit,DocKind} from './state';
import type {PageSupport} from '../pdf/page-support';
import type {PdfDocument} from '../pdf/engine';
import {wrapOcrDocument} from '../ocr/wrapped-document';
import type {OcrPage} from '../ocr/text';
const verified=new WeakSet<object>();
export interface SampleProof {readonly file:string;readonly sourceSha256:string;readonly format:DocKind;readonly locale:Locale;readonly task:{firm:string}}
export interface PreparedAnalysis {schema:number;appVersion:string;modelVersion:string;sourceSha256:string;format:DocKind;locale:Locale;pageSupport:PageSupport[];hits:Hit[];texts:string[];task:SampleProof['task']}
export function isVerifiedSample(value:unknown):value is SampleProof{return typeof value==='object'&&value!==null&&verified.has(value);}
async function digest(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>)),b=>b.toString(16).padStart(2,'0')).join('');}
/** Nur feste App-Ressourcen; niemals eine Nutzerdatei oder einen frei angegebenen Pfad akzeptieren. */
export async function loadSample(locale:Locale,format:DocKind,signal:AbortSignal){
 if(manifest.appVersion!==packageInfo.version||manifest.modelVersion!==models.models.find(m=>m.key==='gliner-2.5')?.revision)throw Error('sample-version');
 const entry=manifest.entries.find(e=>e.locale===locale&&e.format===format);if(!entry)throw Error('sample-unavailable');
 const read=async(file:string,size:number)=>{const response=await fetch('/samples/'+file,{signal});if(!response.ok)throw Error('sample-unavailable');const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length!==size)throw Error('sample-integrity');return bytes;};
 const bytes=await read(entry.file,entry.sourceBytes),json=await read(entry.analysis,entry.analysisBytes);signal.throwIfAborted();
 if(await digest(bytes)!==entry.sourceSha256||await digest(json)!==entry.analysisSha256)throw Error('sample-integrity');
 const data=JSON.parse(new TextDecoder().decode(json)) as PreparedAnalysis;
 if(data.schema!==1||data.appVersion!==manifest.appVersion||data.modelVersion!==manifest.modelVersion||data.sourceSha256!==entry.sourceSha256||data.format!==format||data.locale!==locale||data.pageSupport.length!==data.texts.length||!data.texts.length||data.texts.length>100||data.hits.length>10000||data.pageSupport.some((p,i)=>p.page!==i||!p.analysable))throw Error('sample-analysis');
 if(typeof data.task?.firm!=='string'||!data.task.firm)throw Error('sample-analysis');
 if(data.hits.some(h=>!Number.isInteger(h.page)||!Number.isInteger(h.span.start)||!Number.isInteger(h.span.end)||h.span.start<0||h.span.end<=h.span.start||data.texts[h.page]?.slice(h.span.start,h.span.end)!==h.span.text))throw Error('sample-analysis');
 const proof:SampleProof=Object.freeze({file:entry.file,sourceSha256:entry.sourceSha256,format,locale,task:Object.freeze(data.task)});verified.add(proof);return {bytes,data,proof};
}
export function preparedPdf(original:PdfDocument,data:PreparedAnalysis){
 if(original.pageCount()!==data.texts.length||data.pageSupport.some(p=>!p.raster&&original.pageText(p.page)!==data.texts[p.page]))throw Error('sample-pages');
 const pages=new Map<number,OcrPage>();for(const p of data.pageSupport)if(p.raster)pages.set(p.page,{text:data.texts[p.page]!,confidence:p.ocr?.confidence??0,words:(p.visibleWords??[]).map(w=>({...w,text:data.texts[p.page]!.slice(w.start,w.end),confidence:0,line:data.texts[p.page]!.slice(0,w.start).split("\n").length-1}))});
 return wrapOcrDocument(original,pages,new Map(pages),data.pageSupport,()=>true);
}

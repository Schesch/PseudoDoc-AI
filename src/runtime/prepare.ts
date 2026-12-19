import {DocxClient} from '../docx/client';
import * as pdfjs from 'pdfjs-dist';
import {prepareOfflineApp} from '../editor/offline-setup';
import {prepareModelCache} from '../detect/model-assets';
import {createNerClient,type NerClient} from '../detect/ner-client';
import {OcrClient,prepareOcrCache} from '../ocr/client';
pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.min.mjs',import.meta.url).href;
export type SetupStage='offline'|'model'|'ocr'|'initializing';
export interface Runtime {unavailable:AbortSignal;ner:NerClient|null;ocr:OcrClient;pdf:pdfjs.PDFWorker;docx:DocxClient;destroy():void}
/** Alle gebündelten Schriftschnitte (Latin + Latin-Ext) vor der Dateiannahme laden, damit Dokumenttext
 *  später keine weitere Schriftdatei anfordert (src/brand/tokens.css). Fehlende Schriften fallen auf Systemschriften zurück. */
export const brandFonts=['400 1em "Mona Sans"','700 1em "Hubot Sans"'];
async function prepareFonts(){if(!('fonts' in document))return;await Promise.all(brandFonts.flatMap(font=>['A','Ā'].map(text=>document.fonts.load(font,text).catch(()=>[]))));}
export async function prepareRuntime(signal:AbortSignal,onProgress:(stage:SetupStage,fraction:number)=>void,sample=false):Promise<Runtime> {
 let ner:NerClient|undefined,ocr:OcrClient|undefined,pdf:pdfjs.PDFWorker|undefined,docx:DocxClient|undefined;
 const lifetime=new AbortController();
 const destroy=()=>{lifetime.abort();ner?.terminate();ocr?.terminate();pdf?.destroy();docx?.terminate();};
 signal.addEventListener('abort',destroy,{once:true});
 try {
  onProgress('offline',0); await prepareOfflineApp();await prepareFonts();signal.throwIfAborted();
  if(!sample){onProgress('model',0);await prepareModelCache('gliner-2.5',signal,p=>onProgress('model',p));}
  onProgress('ocr',0); await prepareOcrCache(signal,p=>onProgress('ocr',p));
  onProgress('initializing',0);
  ocr=new OcrClient();await ocr.ready;signal.throwIfAborted();
  if(!sample){ner=createNerClient('gliner-2.5');await ner.ready;signal.throwIfAborted();}
  pdf=new pdfjs.PDFWorker();await pdf.promise;signal.throwIfAborted();
  if(pdf.port instanceof Worker){
   const lost=()=>lifetime.abort();
   pdf.port.addEventListener('error',lost,{once:true});
   pdf.port.addEventListener('messageerror',lost,{once:true});
  }
  docx=new DocxClient();await docx.ready;signal.throwIfAborted();
  const unavailable=AbortSignal.any([lifetime.signal,ocr.stopped,docx.stopped,...(ner?[ner.stopped]:[])]);
  unavailable.throwIfAborted();
  onProgress('initializing',1);
  return {ner:ner??null,ocr,pdf,docx,unavailable,destroy};
 } catch(error) {destroy();throw error;}
 finally {signal.removeEventListener('abort',destroy);}
}

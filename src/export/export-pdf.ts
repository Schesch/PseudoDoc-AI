import type * as pdfjs from 'pdfjs-dist';
import type {PdfDocument} from '../pdf/engine';
import type {OcrClient} from '../ocr/client';
import {verifyOcrExport} from '../ocr/verify';
import {prepareFrames,verifyPagePixels} from './raster-pdf';
import {inside,overlaps} from '../graphics/review';
import {acceptedHits,canExport,type State} from '../editor/state';
import {PdfCheckError,verifyPdf} from './verify';
/** Kein Browserdownload im Dienst: eine fehlgeschlagene Kontrolle liefert keine Bytes. */
export async function exportPdf(doc:PdfDocument,state:State,worker:pdfjs.PDFWorker,ocr:OcrClient,signal:AbortSignal) {
 if(state.status!=='ready'||!canExport(state)||state.pageCount!==doc.pageCount()) throw new Error('export-gate');
 signal.throwIfAborted();
 const hits=acceptedHits(state), needles=[...new Set(hits.map(h=>h.span.text))];
 const regions=[...hits.flatMap(hit=>{const boxes=doc.spanBoxes(hit.page,hit.span.start,hit.span.end);if(!boxes.length)throw new PdfCheckError(hit.page,Error('raster-word-geometry'));return boxes.map(box=>({page:hit.page,text:hit.span.text,box}));}),...state.boxes.map(b=>({...b,text:''}))];
 for(const {page,box} of regions){const size=doc.pageSize(page);if(!inside(box,{x0:0,y0:0,x1:size.width,y1:size.height}))throw new PdfCheckError(page,Error('raster-word-geometry'));}
 const allowed=Array.from({length:doc.pageCount()},(_,page)=>{
  const text=doc.pageText(page),marks=new Uint8Array(text.length);
  for(const h of hits.filter(h=>h.page===page)){
   const {start,end,text:value}=h.span;
   if(start<0||end<=start||end>text.length||text.slice(start,end)!==value)throw new PdfCheckError(page,Error('raster-word-geometry'));
   marks.fill(1,start,end);
  }
  return text.split('').filter((_,i)=>!marks[i]).join('');
 }).join('\n');
 const frames=prepareFrames(doc,state,regions,signal);
 const kept=state.hits.filter(h=>!h.accepted&&!frames.has(h.page)).map(h=>({page:h.page,text:h.span.text,boxes:doc.spanBoxes(h.page,h.span.start,h.span.end)}))
  .filter(h=>!h.boxes.some(b=>regions.some(r=>r.page===h.page&&overlaps(b,r.box))));
 const result=doc.redactAndExport(needles,state.boxes,{rasters:frames,ranges:hits.map(h=>({...h.span,page:h.page,replacement:null})),blackBoxes:true,replacementFor:()=>null});
 await verifyPdf(result.bytes,worker,needles,allowed,regions,doc.pageCount(),signal,frames,kept);
 verifyPagePixels(result.bytes,doc,state,regions,signal);
 if(frames.size)await verifyOcrExport(result.bytes,worker,ocr,[...frames.keys()],regions,needles,allowed,signal,true);
 signal.throwIfAborted();
 return {bytes:result.bytes,redactionCount:regions.length,appliedHits:hits.length,checkedPages:doc.pageCount(),ocrPages:frames.size};
}

import type {PdfBox,PdfDocument,RasterFrame} from '../pdf/engine';
import type {GraphicRegion} from '../graphics/review';
import type {OcrClient} from './client';
import {ocrPage,OCR_SCALE,type OcrPage,type OcrWord} from './text';

const normalized=(s:string)=>s.normalize('NFKC').replace(/[\u00ad\s]/gu,'');
const overlaps=(a:PdfBox,b:PdfBox)=>a.x1>b.x0&&a.x0<b.x1&&a.y1>b.y0&&a.y0<b.y1;
function positioned(ink:PdfBox,b:PdfBox){
 return ink.x0>=b.x0-1.5&&ink.x1<=b.x1+1.5&&ink.y0>=b.y0-1.5&&ink.y1<=b.y1+1.5;
}
async function readCrop(canvas:HTMLCanvasElement,b:PdfBox,client:OcrClient){
 const crop=document.createElement('canvas'),k=OCR_SCALE,pad=10,l=Math.floor(b.x0*k),t=Math.floor(b.y0*k);
 const w=Math.ceil(b.x1*k)-l,h=Math.ceil(b.y1*k)-t;
 crop.width=w+2*pad;crop.height=h+2*pad;
 try{
  const ctx=crop.getContext('2d');if(!ctx)throw Error('crop-canvas');
  ctx.fillStyle='white';ctx.fillRect(0,0,crop.width,crop.height);ctx.drawImage(canvas,l,t,w,h,pad,pad,w,h);
  const blob=await new Promise<Blob>((ok,fail)=>crop.toBlob(v=>v?ok(v):fail(Error('crop-render'))));
  const result=ocrPage(await client.recognize(new Uint8Array(await blob.arrayBuffer()),true),k,crop.width,crop.height);
  return result.words.map(word=>({...word,box:{x0:word.box.x0+(l-pad)/k,x1:word.box.x1+(l-pad)/k,y0:word.box.y0+(t-pad)/k,y1:word.box.y1+(t-pad)/k}}));
 }finally{crop.width=crop.height=0;}
}
function visibleInk(b:PdfBox,before:Uint8ClampedArray,after:RasterFrame){
 const k=OCR_SCALE;let changes=0;
 for(let y=Math.floor(b.y0*k);y<Math.ceil(b.y1*k);y++)for(let x=Math.floor(b.x0*k);x<Math.ceil(b.x1*k);x++){
  const p=y*after.width+x;
  if([0,1,2].some(c=>Math.abs(before[4*p+c]!-after.rgb[3*p+c]!)>35))changes++;
 }
 return changes>=Math.max(3,(b.x1-b.x0)*(b.y1-b.y0)*.035);
}
// Exakte Stellen behalten ihre Originalindizes. Ein Wort darf nur am eigenen Ort belegt werden.
// Zusatztext aus Bildern erhält neue Indizes; er gelangt ausschließlich in die lokale Prüfung.
function similarToken(a:string,b:string){
 if(a===b)return true;if(!a||!b)return false;
 // Distanz nur auf kurzen OCR-Wörtern bestimmen, nie eine lange Zeichenkette quadratisch auswerten.
 if(a.length>120||b.length>120)return false;
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const next=[i];for(let j=1;j<=b.length;j++)next.push(Math.min(next[j-1]!+1,row[j]!+1,row[j-1]!+Number(a[i-1]!==b[j-1])));row=next;
 }
 return row[b.length]!<=Math.max(1,Math.floor(Math.max(a.length,b.length)*.3));
}
export async function reviewDigital(doc:PdfDocument,page:number,ocr:OcrPage,canvas:HTMLCanvasElement,
 pixels:Uint8ClampedArray,client:OcrClient,hidden:boolean,signal:AbortSignal){
 const text=doc.pageText(page),size=doc.pageSize(page),words:OcrWord[]=[],regions:GraphicRegion[]=[];
 if(text.length>160000||ocr.words.length>2500)return null;
 let background:RasterFrame|undefined,line=0,last=0;
 const occupied:PdfBox[]=[],used=new Set<OcrWord>();
 for(const token of text.matchAll(/\S+/gu)){
  signal.throwIfAborted();
  const value=token[0],start=token.index!,end=start+value.length;
  const boxes=doc.spanBoxes(page,start,end);if(boxes.length!==1)return null;
  const b=boxes[0]!;
  if(!Object.values(b).every(Number.isFinite)||b.x0<0||b.y0<0||b.x1>size.width+.01||b.y1>size.height+.01||b.x0>=b.x1||b.y0>=b.y1)return null;
  if(text.slice(last,start).includes('\n'))line++;last=end;
  if(occupied.some(p=>Math.abs(p.x0-b.x0)<.5&&Math.abs(p.x1-b.x1)<.5&&Math.abs(p.y0-b.y0)<.5&&Math.abs(p.y1-b.y1)<.5))return null;
  const candidates=ocr.words.filter(w=>positioned(w.box,b)),same=(ws:OcrWord[])=>ws.length>0&&ws.every(w=>w.confidence>=55)&&normalized(ws.map(w=>w.text).join(''))===normalized(value);
  const aligned=candidates.filter(w=>!used.has(w));
  let exact=same(aligned),wordBox=b;
  if(exact){
   const box={x0:Math.min(...aligned.map(w=>w.box.x0)),y0:Math.min(...aligned.map(w=>w.box.y0)),x1:Math.max(...aligned.map(w=>w.box.x1)),y1:Math.max(...aligned.map(w=>w.box.y1))};
   const tolerance=/^[\p{P}\p{S}]$/u.test(value)?26:2;
   exact=b.x1-b.x0<=(box.x1-box.x0)*2.5+tolerance&&b.y1-b.y0<=(box.y1-box.y0)*2.5+tolerance;
   if(exact)wordBox=box;
  }
  if(!exact){
   const local=await readCrop(canvas,b,client);signal.throwIfAborted();
   exact=local.every(w=>positioned(w.box,b))&&same(local);
   if(!exact){
    if(hidden||!doc.renderWithoutText)return null;
    background??=doc.renderWithoutText(page,OCR_SCALE);
    if(background.width!==canvas.width||background.height!==canvas.height||!visibleInk(b,pixels,background))return null;
    // Ein klar lesbares, anderslautendes Wort am gleichen Ort ist ein Widerspruch.
    const letters=(s:string)=>normalized(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    const left=letters(value),right=letters(local.map(w=>w.text).join(''));
    if(left.length>1&&right.length>1&&local.every(w=>w.confidence>=85)&&!similarToken(left,right))return null;
    regions.push({id:'p'+page+'u'+start,box:b,uncertain:true});
   }
  }
  for(const w of aligned)used.add(w);
  occupied.push(b);words.push({text:value,start,end,line,confidence:exact?100:0,box:wordBox});
 }
 let combined=text;
 for(const w of ocr.words){
  if(used.has(w))continue;
  // Bereits vollständig belegte Digitaltinte nicht doppelt anbieten. Ein nur
  // teilweise überlappendes OCR-Wort kann daneben sensible Zusatzzeichen tragen.
  if(words.some(d=>normalized(d.text)===normalized(w.text)&&positioned(w.box,d.box)))continue;
  if(occupied.some(b=>overlaps(b,w.box))){
   regions.push({id:'p'+page+'o'+w.start,box:w.box,uncertain:true});continue;
  }
  if(w.confidence<55){regions.push({id:'p'+page+'o'+w.start,box:w.box,uncertain:true});continue;}
  const start=combined.length+1;combined+='\n'+w.text;
  if(combined.length>160000)return null;
  words.push({...w,start,end:combined.length,line:++line});
 }
 return {text:combined,words,regions};
}

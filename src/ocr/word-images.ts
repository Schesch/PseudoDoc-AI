import {appearance} from './graphic-objects';
import {separateEmblems} from './graphic-design';
import {graphicRegions} from './graphic-regions';
import {explainsImageInk,ocrPage,type OcrWord} from './text';
import type {OcrClient} from './client';
import type {PixelImage,WordImage} from '../docx/types';
import {DocxError,imageRegion} from '../docx/types';
import type {GraphicRegion} from '../graphics/review';
import type {PdfBox} from '../pdf/engine';
import type {Span} from '../core/types';
import {overlaps} from '../graphics/review';

type Part=Pick<GraphicRegion,'box'|'reason'|'text'>;
type Detect=(s:string)=>Promise<Span[]>;
function union(a:PdfBox,b:PdfBox):PdfBox{return {x0:Math.min(a.x0,b.x0),y0:Math.min(a.y0,b.y0),x1:Math.max(a.x1,b.x1),y1:Math.max(a.y1,b.y1)};}
const area=(b:PdfBox)=>(b.x1-b.x0)*(b.y1-b.y0);
function add(parts:Part[],part:Part){
 const prior=parts.find(p=>p.reason===part.reason&&p.text===part.text&&overlaps(p.box,part.box)&&area(union(p.box,part.box))<=1.16*Math.max(area(p.box),area(part.box)));
 if(prior)prior.box=union(prior.box,part.box);else parts.push(part);
}
function padded(w:OcrWord,img:PixelImage){return {x0:Math.max(0,w.box.x0-2),y0:Math.max(0,w.box.y0-2),x1:Math.min(img.width,w.box.x1+2),y1:Math.min(img.height,w.box.y1+2)};}
// Eine OCR-Wortbox kann ein benachbartes Signet und viel Weißraum umfassen.
// Auf der vom Signet getrennten Ansicht eng auf die tatsächlichen Schriftpixel
// begrenzen. Ohne trennbares Signal gilt die vollständige Originalbox.
function inkBox(word:OcrWord,img:PixelImage,data:Uint8ClampedArray,changed:boolean){
 const b=padded(word,img);if(!changed)return b;
 let x0=b.x1,y0=b.y1,x1=b.x0,y1=b.y0;
 for(let y=Math.floor(b.y0);y<Math.ceil(b.y1);y++)for(let x=Math.floor(b.x0);x<Math.ceil(b.x1);x++){
  const k=4*(y*img.width+x);if(Math.min(data[k]!,data[k+1]!,data[k+2]!)>=251)continue;
  x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+1);y1=Math.max(y1,y+1);
 }
 return x1>x0&&y1>y0?{x0:Math.max(b.x0,x0-2),y0:Math.max(b.y0,y0-2),x1:Math.min(b.x1,x1+2),y1:Math.min(b.y1,y1+2)}:b;
}
async function examine(img:PixelImage,ocr:OcrClient,detect:Detect,signal:AbortSignal){
 const {width,height,rgba}=img,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('image-canvas');
 const parts:Part[]=[];let transparent=false;
 for(let i=3;i<rgba.length;i+=4)if(rgba[i]!==255){transparent=true;break;}
 try{
  for(const bg of transparent?[255,0]:[255]){
   signal.throwIfAborted();const data=ctx.createImageData(width,height);let varied=false;
   for(let i=0;i<rgba.length;i+=4){
    const a=rgba[i+3]!/255;for(let c=0;c<3;c++){data.data[i+c]=rgba[i+c]!*a+bg*(1-a);if(i&&data.data[i+c]!==data.data[c])varied=true;}
    data.data[i+3]=255;
   }
   if(!varied)continue;
   const recognize=async()=>{
    ctx.putImageData(data,0,0);
    const blob=await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('image-render'))));
    const read=ocrPage(await ocr.recognize(new Uint8Array(await blob.arrayBuffer())),1,width,height);
    signal.throwIfAborted();return read;
   };
   const emblems:PdfBox[]=[],cutouts:PdfBox[]=[];
   const original=await recognize(),changed=separateEmblems(data.data,width,height,1,emblems,cutouts);

   const visible=changed?await recognize():original;
   const concurs=(w:OcrWord,v:OcrWord)=>{
    const a=w.box,b=v.box,tol=1;
    return w.text.normalize('NFC')===v.text.normalize('NFC')&&b.x0>=a.x0-tol&&b.y0>=a.y0-tol&&b.x1<=a.x1+tol&&b.y1<=a.y1+tol&&
     Math.abs((a.x0+a.x1)-(b.x0+b.x1))<=(a.x1-a.x0)*.7&&Math.abs((a.y0+a.y1)-(b.y0+b.y1))<=(a.y1-a.y0)*.5;
   };
   const corroborated=(w:OcrWord)=>{
    const matches=visible.words.filter(v=>v.confidence>=55&&concurs(w,v));
    return matches.length===1&&original.words.filter(v=>concurs(v,matches[0]!)).length===1?matches[0]:undefined;
   };
   for(const read of new Set([original,visible])){
    for(const span of await detect(read.text)){
     const words=read.words.filter(w=>w.start<span.end&&w.end>span.start);
     if(!words.length)throw new DocxError('docxGeometry');
     for(const w of words){
      const match=read===original&&changed?corroborated(w):w;
      const box=match?inkBox(match,img,data.data,changed):padded(w,img);
      add(parts,{box,reason:'sensitive',text:span.text});
     }
    }
    for(const w of read.words)if(w.confidence<55){
     const match=changed&&read===original?corroborated(w):w;
     if(match&&match.confidence>=55)continue;
     add(parts,{box:match?inkBox(match,img,data.data,changed):padded(w,img),reason:'ocr'});
    }
   }
   for(const r of graphicRegions(data.data,width,height,[...visible.words,...original.words].filter(explainsImageInk),1,0,img,emblems,[...original.words,...visible.words],cutouts))
    if(r.uncertain)add(parts,{box:r.box,reason:'unclear'});

  }
  // Jede belegte Stelle bleibt separat änderbar. Eine geometrische Hülle um
  // weit auseinander liegende Punkte würde dazwischen liegendes Briefpapier löschen.
  if(parts.length>512)throw new DocxError('docxGeometry');
  return parts;
 }finally{canvas.width=canvas.height=0;}
}
export function wordImageAnalysis(ocr:OcrClient,detect:Detect,signal:AbortSignal){
 const cache=new WeakMap<Uint8Array,Part[]>();
 return async (image:WordImage):Promise<GraphicRegion[]>=>{
  let parts=cache.get(image.rgba);if(!parts){parts=await examine(image,ocr,detect,signal);cache.set(image.rgba,parts);}
  return [{...imageRegion(image),imageId:image.id,optional:true,kind:'graphic',reason:'layout',appearance:appearance(new Uint8ClampedArray(image.rgba.buffer,image.rgba.byteOffset,image.rgba.length),image.width,image.height,{x0:0,y0:0,x1:image.width,y1:image.height},1)},
   ...parts.map((p,i)=>({...p,reason:p.reason==='unclear'&&area(p.box)>.8*image.width*image.height?'image' as const:p.reason,id:image.id+'-ink'+i,imageId:image.id,kind:'unreadable-text' as const,uncertain:true}))];
 };
}

import type {OcrClient} from './client';
import {ocrPage,type OcrPage} from './text';
/** Drehung nur zur OCR. Alle Positionen gehen vor dem Abgleich zurück in die sichtbare Seite. */
export async function readUpright(canvas:HTMLCanvasElement,rotation:number,scale:number,client:OcrClient):Promise<OcrPage>{
 const w=canvas.width,h=canvas.height,turned=document.createElement('canvas');
 const side=rotation===90||rotation===270;turned.width=side?h:w;turned.height=side?w:h;
 const ctx=turned.getContext('2d');if(!ctx)throw Error('ocr-orientation');
 try{
  if(rotation===90)ctx.setTransform(0,-1,1,0,0,w);
  else if(rotation===270)ctx.setTransform(0,1,-1,0,h,0);
  else ctx.setTransform(-1,0,0,-1,w,h);
  ctx.drawImage(canvas,0,0);const blob=await new Promise<Blob>((ok,fail)=>turned.toBlob(b=>b?ok(b):fail(Error('ocr-orientation'))));
  const result=ocrPage(await client.recognize(new Uint8Array(await blob.arrayBuffer())),scale,turned.width,turned.height);
  for(const word of result.words){const b=word.box;
   word.box=rotation===90?{x0:w/scale-b.y1,y0:b.x0,x1:w/scale-b.y0,y1:b.x1}:rotation===270?{x0:b.y0,y0:h/scale-b.x1,x1:b.y1,y1:h/scale-b.x0}:
    {x0:w/scale-b.x1,y0:h/scale-b.y1,x1:w/scale-b.x0,y1:h/scale-b.y0};
  }
  return result;
 }finally{turned.width=turned.height=0;}
}

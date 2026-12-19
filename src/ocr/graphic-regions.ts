import {alternatingBars,skipLinearShading} from './graphic-shading';
import {graphicObjects} from './graphic-objects';
import {ParallelBars} from './parallel-bars';
import type {PdfDocument,PdfBox} from '../pdf/engine';
import type {GraphicRegion} from '../graphics/review';
import type {OcrPage,OcrWord} from './text';

// Eine Textschicht muss nicht nur den Namen, sondern dieselbe sichtbare Stelle beschreiben.
export function corroborateWords(doc:Pick<PdfDocument,'pageText'|'spanBoxes'>,page:number,ocr:OcrPage):OcrWord[]|null {
 if(doc.pageText(page).length>160000||ocr.words.length>2500)return null;
 const words:OcrWord[]=[],used=new Set<number>();
 for(const m of doc.pageText(page).matchAll(/\S+/gu)){
  const boxes=doc.spanBoxes(page,m.index!,m.index!+m[0].length);
  if(boxes.length!==1)return null;
  const b=boxes[0]!;
  const candidates=ocr.words.map((w,k)=>({w,k})).filter(({w,k})=>{
   if(used.has(k)||w.text.normalize('NFC')!==m[0].normalize('NFC')||w.confidence<55)return false;
   const v=w.box,tol=1.25;
   // Der Schriftkegel eines einzelnen Satzzeichens kann deutlich höher als seine Tinte sein.
   const allowance=/^[\p{P}\p{S}]$/u.test(m[0])?26:2;
   // Die Digitalbox umfasst die sichtbaren Glyphen und bleibt in beiden Achsen plausibel.
   return v.x0>=b.x0-tol&&v.x1<=b.x1+tol&&v.y0>=b.y0-tol&&v.y1<=b.y1+tol&&
    b.x1-b.x0<=(v.x1-v.x0)*2.5+allowance&&b.y1-b.y0<=(v.y1-v.y0)*2.5+allowance;
  });
  if(candidates.length!==1)return null;
  const i=candidates[0]!.k;
  used.add(i);words.push({...ocr.words[i]!,start:m.index!,end:m.index!+m[0].length});
 }
 return words;
}

// Lokale Tinte außerhalb gelesener Wörter. Gleichförmige Flächen und lange
// gerade Linien werden pixelweise ausgeschlossen, auch auf farbigem Briefpapier.
export function graphicRegions(pixels:Uint8ClampedArray,width:number,height:number,words:readonly OcrWord[],scale:number,page:number,size:{width:number;height:number},precision:readonly PdfBox[]=[],evidence:readonly OcrWord[]=words,cutouts:readonly PdfBox[]=[]):GraphicRegion[] {
 if(pixels.length!==4*width*height)throw Error('graphic-pixels');
 const count=width*height,skip=new Uint8Array(count),color=new Uint16Array(count),hist=new Uint32Array(32768);
 for(let i=0;i<count;i++){
  const p=i*4,code=((pixels[p]!>>3)<<10)|((pixels[p+1]!>>3)<<5)|(pixels[p+2]!>>3);
  color[i]=code;hist[code]=hist[code]!+1;
 }
 let bg=0;for(let i=1;i<hist.length;i++)if(hist[i]!>hist[bg]!)bg=i;
 // Der häufigste Farbeimer allein kann auch Inhalt sein: nur überwiegende
 // Grundfarbe als Hintergrund verwenden; feine Abweichungen darin untersuchen.
 const sample=new Int32Array(3);let samples=0;
 for(let i=0;i<count;i++)if(color[i]===bg&&samples<1024){samples++;for(let c=0;c<3;c++)sample[c]=sample[c]!+pixels[4*i+c]!;}
 const background=Array.from(sample,n=>Math.round(n/Math.max(samples,1)));
 if(hist[bg]!>count*.5)for(let i=0;i<count;i++)if(color[i]===bg&&Math.max(Math.abs(pixels[i*4]!-background[0]!),Math.abs(pixels[i*4+1]!-background[1]!),Math.abs(pixels[i*4+2]!-background[2]!))<=2)skip[i]=1;
 for(const w of words){
  if(w.confidence<55)continue;
  const b=w.box,left=Math.max(0,Math.floor(b.x0*scale)-2),right=Math.min(width,Math.ceil(b.x1*scale)+2);
  for(let y=Math.max(0,Math.floor(b.y0*scale)-2);y<Math.min(height,Math.ceil(b.y1*scale)+2);y++)skip.fill(1,y*width+left,y*width+right);
 }
 const horizontal=new ParallelBars(false,scale),vertical=new ParallelBars(true,scale);
 const run=(start:number,step:number,length:number,min:number,bars:ParallelBars,cross:number)=>{
  for(let at=0;at<length;){let end=at+1;
   const base=(start+at*step)*4;
   while(end<length){
    const next=(start+end*step)*4;
    if(Math.abs(pixels[next]!-pixels[base]!)>1||Math.abs(pixels[next+1]!-pixels[base+1]!)>1||Math.abs(pixels[next+2]!-pixels[base+2]!)>1)break;
    end++;
   }
   if(end-at>=Math.max(12,9*scale)&&color[start+at*step]!==bg)bars.add(cross,at,end);
   if(end-at>=min)for(let j=at;j<end;j++)skip[start+j*step]=1;
   at=end;
  }
 };
 const minX=Math.max(32*scale,Math.ceil(width/12)),minY=Math.max(32*scale,Math.ceil(height/16));
 for(let y=0;y<height;y++)run(y*width,1,width,minX,horizontal,y);
 for(let x=0;x<width;x++)run(x,width,height,minY,vertical,x);
 skipLinearShading(pixels,skip,width,height,scale);
 for(const b of precision){
  for(let y=Math.floor(b.y0*scale);y<Math.min(height,Math.ceil(b.y1*scale));y++)for(let x=Math.floor(b.x0*scale);x<Math.min(width,Math.ceil(b.x1*scale));x++){
   const p=y*width+x;if(!skip[p])skip[p]=2;
  }
 }
 // Helle Schrift im neutralisierten Signet wird mit derselben Objekt-/Glyphenregel
 // wie dunkle Schrift geprüft. Einzelne helle Ecken werden dadurch nicht zu Masken.
 for(const b of cutouts)for(let y=Math.max(0,Math.floor(b.y0*scale));y<Math.min(height,Math.ceil(b.y1*scale));y++)skip.fill(0,y*width+Math.max(0,Math.floor(b.x0*scale)),y*width+Math.min(width,Math.ceil(b.x1*scale)));
 if(cutouts.length)for(const w of words){
  if(w.confidence<55)continue;const b=w.box;
  for(let y=Math.max(0,Math.floor(b.y0*scale)-2);y<Math.min(height,Math.ceil(b.y1*scale)+2);y++)skip.fill(1,y*width+Math.max(0,Math.floor(b.x0*scale)-2),y*width+Math.min(width,Math.ceil(b.x1*scale)+2));
 }
 const out=graphicObjects(pixels,skip,width,height,scale,size,evidence);
 for(const [bars,isVertical] of [[horizontal,false],[vertical,true]] as const)for(const box of bars.collect().filter(b=>alternatingBars(pixels,width,height,b,scale,isVertical)))out.push({id:'',kind:'unreadable-text',uncertain:true,reason:'unclear',box:{...box,x1:Math.min(box.x1,size.width),y1:Math.min(box.y1,size.height)}});
 if(out.length>2048)throw Error('graphic-geometry-budget');
 return out.map((r,i)=>({...r,id:'p'+page+'g'+i}));
}
export function includeImages(regions:GraphicRegion[],images:readonly {x0:number;y0:number;x1:number;y1:number}[],size:{width:number;height:number},page:number){
 for(const [index,im] of images.entries()){
  const box={x0:Math.max(0,im.x0),y0:Math.max(0,im.y0),x1:Math.min(size.width,im.x1),y1:Math.min(size.height,im.y1)};
  if(box.x0>=box.x1||box.y0>=box.y1||(box.x1-box.x0)*(box.y1-box.y0)>=size.width*size.height*.9)continue;
  for(let i=regions.length-1;i>=0;i--){const r=regions[i]!;if(r.optional&&r.box.x0>=box.x0-2&&r.box.y0>=box.y0-2&&r.box.x1<=box.x1+2&&r.box.y1<=box.y1+2)regions.splice(i,1);}
  regions.push({kind:'graphic',id:'p'+page+'i'+index,box,optional:true,reason:'layout'});
 }
}

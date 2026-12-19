import type {PdfBox} from '../pdf/engine';
import type {GraphicRegion} from '../graphics/review';
import type {OcrWord} from './text';

// 5 pt verbindet Buchstabenabstände im 6-pt-Messfall, nicht entfernte Tabellenzellen.
export const OBJECT_GAP_PT=5, NOISE_PT=1.5, GLYPH_MIN_PT=4, GLYPH_MAX_PT=40;
type Component=PdfBox&{ink:number};
const union=(a:PdfBox,b:PdfBox):PdfBox=>({x0:Math.min(a.x0,b.x0),y0:Math.min(a.y0,b.y0),x1:Math.max(a.x1,b.x1),y1:Math.max(a.y1,b.y1)});
const near=(a:PdfBox,b:PdfBox,d:number)=>a.x0<=b.x1+d&&b.x0<=a.x1+d&&a.y0<=b.y1+d&&b.y0<=a.y1+d;
function glyph(c:Component){const w=c.x1-c.x0,h=c.y1-c.y0,fill=c.ink/(w*h);return h>=GLYPH_MIN_PT&&h<=GLYPH_MAX_PT&&w>=.5&&w<=h*2&&fill>=.06&&fill<=.9;}
/** Auch schräge Zeilen: drei ähnlich hohe Komponenten entlang derselben Grundlinie. */
export function resemblesText(parts:Component[]):boolean{
 const letters=parts.filter(glyph).sort((a,b)=>a.x0-b.x0);
 for(let i=0;i<letters.length;i++)for(let j=i+1;j<Math.min(letters.length,i+5);j++){
  const a=letters[i]!,b=letters[j]!,h=a.y1-a.y0,dx=(b.x0+b.x1-a.x0-a.x1)/2;
  if(dx<=0||dx>h*4)continue;
  const slope=((b.y0+b.y1-a.y0-a.y1)/2)/dx;
  if(Math.abs(slope)>1)continue;
  if(letters.filter(c=>{const ch=c.y1-c.y0;return ch>=h*.5&&ch<=h*1.8&&Math.abs((c.y0+c.y1-a.y0-a.y1)/2-slope*(c.x0+c.x1-a.x0-a.x1)/2)<=h*.35;}).length>=3)return true;
 }
 return false;
}
export function graphicObjects(pixels:Uint8ClampedArray,skip:Uint8Array,width:number,height:number,scale:number,size:{width:number;height:number},evidence:readonly OcrWord[]):GraphicRegion[]{
 const queue=new Int32Array(width*height),parts:Component[]=[];
 for(let p=0;p<skip.length;p++){
  if(skip[p]===1)continue;
  let used=1,x0=p%width,x1=x0+1,y0=Math.floor(p/width),y1=y0+1;queue[0]=p;skip[p]=1;
  for(let n=0;n<used;n++){
   const at=queue[n]!,x=at%width,y=Math.floor(at/width);x0=Math.min(x0,x);x1=Math.max(x1,x+1);y1=Math.max(y1,y+1);
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const u=x+dx,v=y+dy;if(u<0||u>=width||v<0||v>=height)continue;
    const q=v*width+u;if(skip[q]===1)continue;skip[q]=1;queue[used++]=q;
   }
  }
  if((x1-x0)/scale<NOISE_PT&&(y1-y0)/scale<NOISE_PT)continue;
  // Dünne Anschlussreste an ausgeschlossenen langen Linien sind keine Glyphen.
  if(Math.min(x1-x0,y1-y0)<.5*scale)continue;
  parts.push({x0:x0/scale,y0:y0/scale,x1:x1/scale,y1:y1/scale,ink:used/(scale*scale)});
  if(parts.length>2048)throw Error('graphic-geometry-budget');
 }
 const objects:{box:PdfBox;parts:Component[]}[]=[];
 for(const p of parts){
  let box:PdfBox=p,members=[p];
  for(let i=0;i<objects.length;i++)if(near(objects[i]!.box,box,OBJECT_GAP_PT)){
   const old=objects.splice(i,1)[0]!;box=union(box,old.box);members.push(...old.parts);i=-1;
  }
  objects.push({box,parts:members});
 }
 if(objects.length>512)throw Error('graphic-geometry-budget');
 const regions:GraphicRegion[]=objects.map(({box,parts})=>{
  const weak=evidence.some(w=>w.confidence<55&&/[\p{L}\p{N}]/u.test(w.text)&&near(box,w.box,0));
  const text=weak||resemblesText(parts);
  const b={x0:Math.max(0,box.x0-1),y0:Math.max(0,box.y0-1),x1:Math.min(size.width,box.x1+1),y1:Math.min(size.height,box.y1+1)};
  return {id:'',kind:text?'unreadable-text':'graphic',box:b,uncertain:text,optional:!text,reason:text?'unclear':'layout',appearance:appearance(pixels,width,height,b,scale)};
 });
 // OCR-Zeichen bleiben auch bei sehr wenig Resttinte eine Textunsicherheit.
 for(const w of evidence)if(w.confidence<55&&/[\p{L}\p{N}]/u.test(w.text)&&!regions.some(r=>r.uncertain&&near(r.box,w.box,0))){
  const box={x0:Math.max(0,w.box.x0),y0:Math.max(0,w.box.y0),x1:Math.min(size.width,w.box.x1),y1:Math.min(size.height,w.box.y1)};
  if(box.x0<box.x1&&box.y0<box.y1)regions.push({id:'',kind:'unreadable-text',uncertain:true,box,reason:'ocr'});
 }
 return regions;
}
// Nur zur Bündelung in der Oberfläche, niemals als Beleg für Exportfreigabe.
export function appearance(pixels:Uint8ClampedArray,width:number,height:number,b:PdfBox,scale:number){
 let hash=2166136261;
 for(let y=Math.max(0,Math.floor(b.y0*scale));y<Math.min(height,Math.ceil(b.y1*scale));y++)for(let x=Math.max(0,Math.floor(b.x0*scale));x<Math.min(width,Math.ceil(b.x1*scale));x++)for(let c=0;c<3;c++)hash=Math.imul(hash^pixels[4*(y*width+x)+c]!,16777619);
 return (hash>>>0).toString(16);
}

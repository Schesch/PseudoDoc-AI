import type {PdfBox} from '../pdf/engine';

// Kurze horizontale Streifen enger Resttinte. Gleiche Intervalle auf folgenden
// Zeilen teilen ein Rechteck, ohne andersfarbige Zwischenfläche einzuschließen.
export function pixelStrips(rows:Map<number,number[]>,scale:number):PdfBox[]{
 type Strip={x0:number;y0:number;x1:number;y1:number};
 const boxes:Strip[]=[],ending=new Map<string,Strip>();
 for(const [y,points] of [...rows].sort(([a],[b])=>a-b)){
  const xs=points.sort((a,b)=>a-b);
  for(let i=0;i<xs.length;){
   const start=xs[i]!,keyY=y/scale;let end=start+1;i++;
   while(i<xs.length&&xs[i]!<=end){end=Math.max(end,xs[i]!+1);i++;}
   const key=start+','+end,last=ending.get(key);
   if(last&&last.y1===keyY){last.y1=(y+1)/scale;continue;}
   const box={x0:start/scale,x1:end/scale,y0:keyY,y1:(y+1)/scale};boxes.push(box);ending.set(key,box);
   if(boxes.length>2048)throw Error('graphic-geometry-budget');
  }
 }
 return boxes;
}

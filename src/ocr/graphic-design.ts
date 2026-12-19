import {pixelStrips} from './pixel-strips';
import type {PdfBox} from '../pdf/engine';
// Nur für die Analyse: Ein isoliertes, regelmäßiges farbiges Signet kann
// erkannte Wörter überragen. Seine spiegelgleichen Farbflächen vom OCR-Hintergrund
// trennen. Abweichende Überdrucke, schwarze Schrift, Codes und Handschrift bleiben.
export function separateEmblems(data:Uint8ClampedArray,width:number,height:number,scale:number,emblems:PdfBox[]=[],cutouts:PdfBox[]=[]){
 const count=width*height,seen=new Uint8Array(count),queue=new Int32Array(count);
 const color=(i:number)=>Math.max(data[i*4]!,data[i*4+1]!,data[i*4+2]!)-Math.min(data[i*4]!,data[i*4+1]!,data[i*4+2]!)>=25;
 let changed=false;
 for(let at=0;at<count;at++){
  if(seen[at]||!color(at))continue;
  let size=1,left=at%width,right=left,top=Math.floor(at/width),bottom=top;
  queue[0]=at;seen[at]=1;
  for(let n=0;n<size;n++){
   const p=queue[n]!,x=p%width,y=Math.floor(p/width);left=Math.min(left,x);right=Math.max(right,x);bottom=Math.max(bottom,y);
   for(let v=Math.max(0,y-1);v<=Math.min(height-1,y+1);v++)for(let u=Math.max(0,x-1);u<=Math.min(width-1,x+1);u++){
    const q=v*width+u;if(!seen[q]&&color(q)){seen[q]=1;queue[size++]=q;}
   }
  }
  const w=right-left+1,h=bottom-top+1;
  if(w*h>1_500_000||Math.min(w,h)<24*scale||w/h<.65||w/h>1.65||size/(w*h)<.46||size/(w*h)>.93)continue;
  let paired=0,runs=0;
  for(let n=0;n<size;n++){
   const p=queue[n]!,x=p%width,q=p-x+left+right-x;
   if(color(q))paired++;
   if(x===left||!color(p-1))runs++;
  }
  if(paired/size<.88||runs/h>5)continue;
  // Nur auf nachweislich hellem Grund neutralisieren; Text/Zeichen im Signet
  // haben oft deutlich andere Farben und zählen nicht zu den gespiegelten Pixeln.
  let bright=0,samples=0;
  for(let y=Math.max(0,top-2);y<=Math.min(height-1,bottom+2);y++)for(let x=Math.max(0,left-2);x<=Math.min(width-1,right+2);x++){
   if(x>=left&&x<=right&&y>=top&&y<=bottom)continue;
   samples++;const p=(y*width+x)*4;if(Math.min(data[p]!,data[p+1]!,data[p+2]!)>235)bright++;
  }
  if(!samples||bright/samples<.9)continue;
  // Spiegelgleiche Silhouette allein genügt nicht. Farbfremde Schrift und
  // unsymmetrische dunkle oder helle Striche im Signet bleiben im Analysebild.
  // Nur ein großflächig belegter Grundton darf die lokale Kantenglättung erklären.
  const palette=new Map<number,number>();
  const hue=(p:number)=>{
   const k=p*4,r=data[k]!,g=data[k+1]!,b=data[k+2]!,max=Math.max(r,g,b),min=Math.min(r,g,b),diff=max-min;
   if(!diff)return -1;
   const h=max===r?(g-b)/diff:max===g?(b-r)/diff+2:(r-g)/diff+4;
   return (Math.round(h*12)+72)%72;
  };
  for(let n=0;n<size;n++){const h=hue(queue[n]!);palette.set(h,(palette.get(h)??0)+1);}
  const [tone,amount]=[...palette].sort((a,b)=>b[1]-a[1])[0]!;
  if(amount<size*.55)continue;
  const sameHue=(p:number)=>{const h=hue(p);if(h<0)return false;const d=Math.abs(tone-h);return Math.min(d,72-d)<=2;};
  const closeColor=(p:number,q:number,tol:number)=>[0,1,2].every(c=>Math.abs(data[p*4+c]!-data[q*4+c]!)<=tol);
  let removed=0;
  for(let n=0;n<size;n++){
   const p=queue[n]!,x=p%width,y=Math.floor(p/width);
   if(!sameHue(p))continue;
   // Eine farblich abgesetzte schmale Spur im gefüllten Motiv ist ein eigener
   // Inhalt. Sie wird nicht aus der Analyse entfernt, auch bei gleichem Farbton.
   let contrast=false;
   for(const d of [3,6,Math.max(8,Math.round(Math.min(w,h)*.08))]){
    if(x-d<0||x+d>=width||y-d<0||y+d>=height)continue;
    const near=[p-d,p+d,p-width*d,p+width*d,p-d-d*width,p+d-d*width,p-d+d*width,p+d+d*width];
    contrast=near.some(q=>sameHue(q)&&!closeColor(p,q,5)&&near.filter(k=>sameHue(k)&&closeColor(q,k,6)).length>=5);
    if(contrast)break;
   }
   if(!contrast){seen[p]=2;removed++;}
  }
  if(!removed)continue;
  const bounds={x0:left/scale,y0:top/scale,x1:(right+1)/scale,y1:(bottom+1)/scale};
  emblems.push(bounds);
  // Weißer Text auf einem farbigen Signet darf beim Neutralisieren nicht mit
  // dem weißen Seitenhintergrund verschmelzen. Eingeschlossene Aussparungen
  // einzeln ausweisen; die farbigen Flächen dazwischen bleiben erhalten.
  const local=new Uint8Array(w*h);
  for(let n=0;n<size;n++){const p=queue[n]!;local[(Math.floor(p/width)-top)*w+p%width-left]=1;}
  const route=new Int32Array(w*h);
  for(let start=0;start<local.length;start++){
   if(local[start])continue;
   let used=1,outside=false,x0=w,x1=0,y0=h,y1=0;route[0]=start;local[start]=1;
   for(let j=0;j<used;j++){
    const k=route[j]!,u=k%w,v=Math.floor(k/w);
    outside||=u===0||v===0||u===w-1||v===h-1;
    x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v);
    for(const next of [u?k-1:-1,u+1<w?k+1:-1,v?k-w:-1,v+1<h?k+w:-1]){
     if(next>=0&&!local[next]){local[next]=1;route[used++]=next;}
    }
   }
   if(!outside){
    if(used>250000)throw Error('graphic-geometry-budget');
    const rows=new Map<number,number[]>();
    for(let j=0;j<used;j++){const k=route[j]!,y=top+Math.floor(k/w);if(!rows.has(y))rows.set(y,[]);rows.get(y)!.push(left+k%w);}
    cutouts.push(...pixelStrips(rows,scale));
   }
   if(cutouts.length>2048)throw Error('graphic-geometry-budget');
  }
  // AA an der Außenkante höchstens um drei Pixel ergänzen und nur, wenn sie
  // auf dem hellen Grund denselben nachgewiesenen Farbton fortsetzt.
  for(let i=0;i<size;i++){
   const p=queue[i]!;if(seen[p]!==2)continue;
   const x=p%width,y=Math.floor(p/width);
   for(let v=Math.max(0,y-3);v<=Math.min(height-1,y+3);v++)for(let u=Math.max(0,x-3);u<=Math.min(width-1,x+3);u++){
    const q=v*width+u,k=4*q;
    if(!seen[q]&&Math.min(data[k]!,data[k+1]!,data[k+2]!)>217&&sameHue(q))seen[q]=3;
   }
  }
  for(let y=Math.max(0,top-3);y<=Math.min(height-1,bottom+3);y++)for(let x=Math.max(0,left-3);x<=Math.min(width-1,right+3);x++){
   const p=y*width+x;if(seen[p]!<2)continue;const k=p*4;data[k]=data[k+1]=data[k+2]=255;
  }
  changed||=removed>0;
 }
 return changed;
}

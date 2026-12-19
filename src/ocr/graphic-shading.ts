import type {PdfBox} from '../pdf/engine';

function gap(data:Uint8ClampedArray,a:number,b:number){
 const i=4*a,j=4*b;
 return Math.max(Math.abs(data[i]!-data[j]!),Math.abs(data[i+1]!-data[j+1]!),Math.abs(data[i+2]!-data[j+2]!));
}
// Erst eine zweidimensionale, durchgängig ebene RGB-Fläche belegt einen
// Druckfarbverlauf. Ein schmaler Strich kann sich damit nicht selbst als
// Hintergrund erklären. Erweiterungen enden am ersten abweichenden Pixel.
export function skipLinearShading(data:Uint8ClampedArray,skip:Uint8Array,width:number,height:number,scale:number){
 const short=Math.max(12,Math.round(12*scale)),long=Math.max(36,Math.round(36*scale));
 for(const [w,h] of [[long,short],[short,long]] as const){
  const strideX=Math.floor(w/2),strideY=Math.floor(h/2);
  for(let y=0;y+h<=height;y+=strideY)for(let x=0;x+w<=width;x+=strideX){
   const origin=y*width+x,right=origin+w-1,lower=origin+(h-1)*width;
   if(Math.max(gap(data,origin,right),gap(data,origin,lower))<2)continue;
   const base=[0,1,2].map(c=>data[4*origin+c]!);
   const dx=base.map((v,c)=>(data[4*right+c]!-v)/(w-1));
   const dy=base.map((v,c)=>(data[4*lower+c]!-v)/(h-1));
   if([...dx,...dy].some(s=>Math.abs(s)>3))continue;
   const fits=(u:number,v:number)=>{
    const p=4*(v*width+u);
    for(let c=0;c<3;c++)if(Math.abs(data[p+c]!-(base[c]!+(u-x)*dx[c]!+(v-y)*dy[c]!))>1.5)return false;
    return true;
   };
   let proven=true;
   for(let v=y;proven&&v<y+h;v++)for(let u=x;u<x+w;u++)if(!fits(u,v)){proven=false;break;}
   if(!proven)continue;
   // Ungeklärte Nachbarpixel eines belegten Verlaufs lokal und präzise maskieren.
   // Eine gemeinsame Hülle um wenige Kantenpixel würde die Tabellenfläche verdecken.
   for(let v=Math.max(0,y-h);v<Math.min(height,y+2*h);v++)for(let u=Math.max(0,x-w);u<Math.min(width,x+2*w);u++){
    const p=v*width+u;if(!skip[p])skip[p]=2;
   }
   for(let v=y;v<y+h;v++){
    skip.fill(1,v*width+x,v*width+x+w);
    for(let u=x-1;u>=Math.max(0,x-w)&&fits(u,v);u--)skip[v*width+u]=1;
    for(let u=x+w;u<Math.min(width,x+2*w)&&fits(u,v);u++)skip[v*width+u]=1;
   }
   const top=Math.max(0,y-h),bottom=Math.min(height,y+2*h);
   const leftByRow=new Int32Array(bottom-top).fill(x+w),rightByRow=new Int32Array(bottom-top).fill(-1);
   function extend(u:number,v:number){
    skip[v*width+u]=1;leftByRow[v-top]=Math.min(leftByRow[v-top]!,u);rightByRow[v-top]=Math.max(rightByRow[v-top]!,u);
   }
   for(let u=x;u<x+w;u++){
    for(let v=y-1;v>=top&&fits(u,v);v--)extend(u,v);
    for(let v=y+h;v<bottom&&fits(u,v);v++)extend(u,v);
   }
   for(let v=top;v<bottom;v++){
    if(rightByRow[v-top]!<0)continue;
    for(let u=leftByRow[v-top]!-1;u>=Math.max(0,x-w)&&fits(u,v);u--)skip[v*width+u]=1;
    for(let u=rightByRow[v-top]!+1;u<Math.min(width,x+2*w)&&fits(u,v);u++)skip[v*width+u]=1;
   }
  }
 }
}
// Gleichlange Läufe eines sanften Farbverlaufs sind keine Codebalken. Ein
// echtes Balkenmuster wiederholt Helligkeits- oder Farbwechsel quer zur Länge.
export function alternatingBars(data:Uint8ClampedArray,width:number,height:number,box:PdfBox,scale:number,vertical:boolean){
 const from=Math.round((vertical?box.x0:box.y0)*scale),to=Math.round((vertical?box.x1:box.y1)*scale);
 const near=(vertical?box.y0:box.x0)*scale,far=(vertical?box.y1:box.x1)*scale;
 let proof=0;
 for(const t of [.23,.5,.77]){
  const line=Math.min((vertical?height:width)-1,Math.floor(near+(far-near)*t));
  let best=0;
  const ref=Math.max(0,from-1),background=vertical?line*width+ref:ref*width+line;
  const sample=(position:number,channel:number)=>{
   const p=vertical?line*width+position:position*width+line;
   // Verschiedenfarbige Balken können dieselbe Distanz zum Grund haben,
   // ohne einzeln in einem RGB-Kanal oft genug zu wechseln.
   return channel===3?gap(data,p,background):data[4*p+channel]!;
  };
  for(let c=0;c<4;c++){
   let dir=0,turns=0,extreme=sample(from,c);
   for(let u=from+1;u<to;u++){
    const v=sample(u,c),delta=v-extreme;
    if(Math.abs(delta)>=3&&Math.sign(delta)!==dir){dir=Math.sign(delta);turns++;extreme=v;}
    else if(dir>0)extreme=Math.max(extreme,v);else if(dir<0)extreme=Math.min(extreme,v);
   }
   best=Math.max(best,turns);
  }
  if(best>=9)proof++;
 }
 return proof===3;
}

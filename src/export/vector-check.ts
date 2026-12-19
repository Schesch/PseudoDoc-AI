import {OPS,Util} from 'pdfjs-dist';
import type {PdfBox} from '../pdf/engine';
type Matrix=[number,number,number,number,number,number];
const identity:Matrix=[1,0,0,1,0,0];
const overlap=(a:PdfBox,b:PdfBox)=>a.x1>b.x0+.6&&a.x0<b.x1-.6&&a.y1>b.y0+.6&&a.y0<b.y1-.6;
/** PDF.js-Operatoren untersuchen, nicht das sichtbare schwarze Endbild.
 * Nur einfache, exakt passende schwarze Schwärzungsrechtecke sind erlaubt.
 * Andere gemalte Vektorpfade im entfernten Bereich führen zum Abbruch. */
export function verifyVectorRegions(ops:{fnArray:number[];argsArray:unknown[][]},viewport:{convertToViewportPoint(x:number,y:number):number[]},regions:readonly PdfBox[]) {
 if(!regions.length)return;
 let matrix:Matrix=[...identity],color='#000000';const stack:{matrix:Matrix;color:string}[]=[];
 const save=()=>stack.push({matrix:[...matrix],color});const restore=()=>{const s=stack.pop();if(!s)throw Error('vector-state');matrix=s.matrix;color=s.color;};
 const point=(x:number,y:number)=>viewport.convertToViewportPoint(matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]);
 const bounds=(a:ArrayLike<number>):PdfBox=>{const p=[point(a[0]!,a[1]!),point(a[2]!,a[1]!),point(a[2]!,a[3]!),point(a[0]!,a[3]!)];return{x0:Math.min(...p.map(v=>v[0]!)),x1:Math.max(...p.map(v=>v[0]!)),y0:Math.min(...p.map(v=>v[1]!)),y1:Math.max(...p.map(v=>v[1]!))};};
 const painted=new Set([OPS.fill,OPS.eoFill,OPS.stroke,OPS.closeStroke,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke]);
 for(let i=0;i<ops.fnArray.length;i++){
  const fn=ops.fnArray[i],args=ops.argsArray[i]??[];
  if(fn===OPS.save){save();continue;}if(fn===OPS.restore){restore();continue;}
  if(fn===OPS.transform){matrix=Util.transform(matrix,args as Matrix) as Matrix;continue;}
  if(fn===OPS.paintFormXObjectBegin){save();if(args[0])matrix=Util.transform(matrix,args[0] as Matrix) as Matrix;continue;}
  if(fn===OPS.paintFormXObjectEnd){restore();continue;}
  if(fn===OPS.setFillRGBColor){color=String(args[0]);continue;}
  if(fn===OPS.shadingFill)throw Error('vector-shading-unverified');
  if(fn!==OPS.constructPath||!painted.has(Number(args[0])))continue;
  const extent=args[2] as ArrayLike<number>|undefined;
  if(!extent||extent.length!==4||!Array.from(extent).every(Number.isFinite))throw Error('vector-bounds');
  const box=bounds(extent);if(!regions.some(r=>overlap(box,r)))continue;
  const paths=args[1] as ArrayLike<ArrayLike<number>>;
  const path=paths?.length===1?Array.from(paths[0]!):[];
  const rectangle=(path.length===12||path.length===13&&path[12]===4)&&path[0]===0&&path[3]===1&&path[6]===1&&path[9]===1&&path[1]===path[10]&&path[2]===path[5]&&path[4]===path[7]&&path[8]===path[11];
  const matching=regions.some(r=>['x0','x1','y0','y1'].every(k=>Math.abs(box[k as keyof PdfBox]-r[k as keyof PdfBox])<.15));
  if(Number(args[0])!==OPS.fill||color!=='#000000'||!rectangle||!matching)throw Error('remaining-vector');
 }
}

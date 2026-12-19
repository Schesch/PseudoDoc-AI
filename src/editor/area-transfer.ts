import type {PdfDocument,PdfBox,BoxRedaction,RasterFrame} from '../pdf/engine';
import {inside} from '../graphics/review';
export type TransferProblem='format'|'rotation'|'crop'|'geometry';
export function transferProblem(doc:PdfDocument,source:number,target:number,box:PdfBox):TransferProblem|null{
 if(!Number.isInteger(target)||target<0||target>=doc.pageCount())return 'geometry';
 const a=doc.pageGeometry?.(source),b=doc.pageGeometry?.(target),sa=doc.pageSize(source),sb=doc.pageSize(target);
 if(!a||!b)return 'geometry';
 if(a.rotation!==b.rotation)return 'rotation';
 if(Math.abs(sa.width-sb.width)>.01||Math.abs(sa.height-sb.height)>.01)return 'format';
 if(![a.media,a.crop,b.media,b.crop].every(v=>v.length===4&&v.every(Number.isFinite)))return 'geometry';
 if(a.media.some((v,i)=>Math.abs(v-b.media[i]!)>.01)||a.crop.some((v,i)=>Math.abs(v-b.crop[i]!)>.01))return 'crop';
 return inside(box,{x0:0,y0:0,x1:sb.width,y1:sb.height})?null:'geometry';
}
/** Nur Vorauswahlhilfe, kein Sicherheitsnachweis. Unterschiedliche Tinte bleibt abgewählt. */
export function sameArea(a:RasterFrame,b:RasterFrame,box:PdfBox,scale:number){
 if(a.width!==b.width||a.height!==b.height||!Number.isFinite(scale)||scale<=0)return false;
 const x=Math.floor(box.x0*scale),y=Math.floor(box.y0*scale),right=Math.ceil(box.x1*scale),bottom=Math.ceil(box.y1*scale);
 if(x<0||y<0||right>a.width||bottom>a.height||x>=right||y>=bottom)return false;
 let sum=0,changed=0,n=0;
 for(let j=y;j<bottom;j++)for(let i=x;i<right;i++){const k=(j*a.width+i)*3;let max=0;for(let c=0;c<3;c++){const delta=Math.abs(a.rgb[k+c]!-b.rgb[k+c]!);if(!Number.isFinite(delta))return false;sum+=delta;max=Math.max(max,delta);}if(max>12)changed++;n++;}
 return sum/(n*3)<=2&&changed/n<=.005;
}
export function transferBoxes(doc:PdfDocument,source:BoxRedaction,pages:readonly number[],groupId:string):BoxRedaction[]{
 if(!groupId||pages.length>100||transferProblem(doc,source.page,source.page,source.box))throw Error('area-transfer-geometry');
 return [...new Set(pages)].filter(page=>page!==source.page).map(page=>{
  if(transferProblem(doc,source.page,page,source.box))throw Error('area-transfer-geometry');
  return {page,box:{...source.box},groupId};
 });
}

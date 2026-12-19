import * as pdfjs from 'pdfjs-dist';
import {verifyVectorRegions} from './vector-check';
import type {PdfBox,RasterFrame} from '../pdf/engine';
import {hasActiveContent} from '../pdf/scrub';
export interface RemovalRegion { page:number; text:string; box:PdfBox }
export type CheckReason='checkText'|'checkImage'|'checkVector'|'checkAnnotation'|'checkGeometry'|'checkAppearance'|'checkConflict'|'checkResources'|'checkUnknown';
export class PdfCheckError extends Error {
 readonly reason:CheckReason;
 constructor(readonly page:number,cause:unknown){super('pdf-page-verification',{cause});
  const code=cause instanceof Error?cause.message:'';
  this.reason=code==='keep-conflict'?'checkConflict':code==='raster-budget'?'checkResources':code==='native-appearance'?'checkAppearance':['raster-geometry','raster-dimensions','raster-word-geometry','raster-placement'].includes(code)?'checkGeometry':code==='region-text'?'checkText':code==='remaining-image'?'checkImage':
   ['remaining-vector','vector-shading-unverified','vector-bounds','vector-state'].includes(code)?'checkVector':code==='annotations'?'checkAnnotation':'checkUnknown';
 }
}

const squash=(s:string)=>s.replace(/\s+/g,'');
/** Der Prüfer liest ausschließlich finale Bytes mit der unabhängigen PDF-Engine. */
export async function verifyPdf(bytes:Uint8Array, worker:pdfjs.PDFWorker, needles:readonly string[], allowedText:string, regions:readonly RemovalRegion[], expectedPages:number, signal:AbortSignal,rasters:ReadonlyMap<number,RasterFrame>=new Map(),retained:readonly {page:number;text:string;boxes:PdfBox[]}[]=[]) {
 const task=pdfjs.getDocument({data:bytes.slice(),worker,useSystemFonts:true,verbosity:0,stopAtErrors:true,useWasm:false,isOffscreenCanvasSupported:false,isImageDecoderSupported:false});
 try {
  const doc=await task.promise;
  if(doc.numPages!==expectedPages) throw new Error('page-count');
  if(await doc.getAttachments() || await doc.getJSActions()) throw new Error('hidden-content');
  let text='';
  for(let i=1;i<=doc.numPages;i++) {
   signal.throwIfAborted();
   try {const page=await doc.getPage(i); const content=await page.getTextContent();
   if((await page.getAnnotations()).length) throw new Error('annotations');
   text+=content.items.map(it=>'str' in it?it.str:'').join(' ')+' ';
   const viewport=page.getViewport({scale:1});
   const ops=await page.getOperatorList();
   const frame=rasters.get(i-1);
   if(frame){
    const allowed=new Set<number>([pdfjs.OPS.save,pdfjs.OPS.restore,pdfjs.OPS.transform,pdfjs.OPS.dependency,pdfjs.OPS.paintImageXObject]);
    if(content.items.some(it=>'str' in it&&it.str)||ops.fnArray.some(op=>!allowed.has(op))||ops.fnArray.filter(op=>op===pdfjs.OPS.paintImageXObject).length!==1)throw Error('remaining-image');
    const id=ops.argsArray[ops.fnArray.indexOf(pdfjs.OPS.paintImageXObject)]![0] as string;
    const objects=id.startsWith('g_')?page.commonObjs:page.objs;
    const img=await new Promise<{width:number;height:number;kind:number;data:Uint8Array}>(resolve=>objects.get(id,resolve));
    if(!img||img.width!==frame.width||img.height!==frame.height||img.kind!==pdfjs.ImageKind.RGB_24BPP||
      img.data?.length!==frame.rgb.length||!img.data.every((v,k)=>v===frame.rgb[k]))throw Error('remaining-image');
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    try{await page.render({canvas,viewport}).promise;}finally{canvas.width=canvas.height=0;}
   }
   verifyVectorRegions(ops,viewport,regions.filter(r=>r.page===i-1).map(r=>r.box));
   const textAt=(boxes:readonly PdfBox[])=>content.items.filter(item=>{
     if(!('str' in item)||!item.str.trim()) return false;
     const [a,b,c,d,x,y]=item.transform; const w=Math.hypot(a!,b!),h=Math.hypot(c!,d!);
     if(!w||!h) return true;
     const dx=item.width*a!/w,dy=item.width*b!/w,hx=item.height*c!/h,hy=item.height*d!/h;
     const pts=[[x!,y!],[x!+dx,y!+dy],[x!+hx,y!+hy],[x!+dx+hx,y!+dy+hy]].map(([px,py])=>viewport.convertToViewportPoint(px!,py!));
     const xs=pts.map(p=>p[0]!),ys=pts.map(p=>p[1]!);
     return boxes.some(box=>Math.max(...xs)>box.x0+.5&&Math.min(...xs)<box.x1-.5&&Math.max(...ys)>box.y0+.5&&Math.min(...ys)<box.y1-.5);
    }).map(it=>'str' in it?it.str:'').join('');
   for(const h of retained.filter(h=>h.page===i-1))if(!squash(textAt(h.boxes)).includes(squash(h.text)))throw Error('keep-conflict');
   for(const region of regions.filter(r=>r.page===i-1)){
    const nearby=textAt([region.box]);
    if(region.text ? squash(nearby).includes(squash(region.text)) : nearby.trim()) throw new Error('region-text');
   }
   page.cleanup();}catch(e){signal.throwIfAborted();throw new PdfCheckError(i-1,e);}
  }
  const meta=await doc.getMetadata();
  const actual=squash(text+' '+Object.values(meta.info??{}).join(' ')); const allowed=squash(allowedText);
  for(const needle of needles) {
   const n=squash(needle); if(n && actual.split(n).length>allowed.split(n).length) throw new Error('remaining-text');
  }
  if(hasActiveContent(bytes)) throw new Error('active-content');
 } finally { await task.destroy(); }
}

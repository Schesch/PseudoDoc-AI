import {zlibSync} from 'fflate';
import {plainTextCommands} from '../pdf/native-commands';
import {safeMixedFontResources,safeContentStreams} from '../pdf/native-page';
import * as m from 'mupdf';
import type {PdfDocument,PdfBox,RasterFrame} from '../pdf/engine';
import type {State} from '../editor/state';
import type {RemovalRegion} from './verify';
import {PdfCheckError} from './verify';
import {inside,masks} from '../graphics/review';

export const rasterScale=2;
export function renderFrame(doc:PdfDocument,page:number):RasterFrame {
 if(!doc.renderPixels)throw Error('missing-pixel-renderer');
 const frame=doc.renderPixels(page,rasterScale),size=doc.pageSize(page);
 if(frame.width!==Math.ceil(size.width*rasterScale)||frame.height!==Math.ceil(size.height*rasterScale)||
  frame.width*frame.height>12_000_000||frame.rgb.length!==frame.width*frame.height*3)throw Error('raster-dimensions');
 return frame;
}
export function prepareFrames(doc:PdfDocument,state:State,regions:RemovalRegion[],signal:AbortSignal){
 const frames=new Map<number,RasterFrame>();let total=0;
 for(const p of state.pageSupport){
  if(!p.raster)continue;
  try{
   signal.throwIfAborted();
   for(const r of p.graphics??[])for(const box of masks(r,state.graphicChoices))regions.push({page:p.page,text:'',box});
   const marked=regions.filter(r=>r.page===p.page);
   for(const h of state.hits.filter(h=>h.page===p.page)){
    const words=p.visibleWords?.filter(w=>w.start<h.span.end&&w.end>h.span.start);
    if(!words?.length||doc.pageText(p.page).slice(h.span.start,h.span.end)!==h.span.text)throw Error('raster-word-geometry');
    for(const {box:w} of words){
     if(h.accepted&&!marked.some(r=>r.box.x0<=w.x0&&r.box.y0<=w.y0&&r.box.x1>=w.x1&&r.box.y1>=w.y1))throw Error('raster-word-geometry');

    }
   }
   const size=doc.pageSize(p.page);
   total+=Math.ceil(size.width*rasterScale)*Math.ceil(size.height*rasterScale);
   if(total>32_000_000)throw Error('raster-budget');
   const frame=renderFrame(doc,p.page);
   for(const {box} of regions.filter(r=>r.page===p.page)) {
    if(!inside(box,{x0:0,y0:0,x1:size.width,y1:size.height}))throw Error('raster-word-geometry');
    const left=Math.floor(box.x0*rasterScale),right=Math.ceil(box.x1*rasterScale);
    for(let y=Math.floor(box.y0*rasterScale);y<Math.ceil(box.y1*rasterScale);y++)frame.rgb.fill(0,3*(y*frame.width+left),3*(y*frame.width+right));
   }
   frames.set(p.page,frame);
  }catch(e){throw new PdfCheckError(p.page,e);}
 }
 return frames;
}

function keys(obj:m.PDFObject,allowed:string[]){
 obj.forEach((_v,k)=>{if(!allowed.includes(String(k)))throw Error('extra-object-key');});
}
function same(a:number,b:number){if(!Number.isFinite(a)||Math.abs(a-b)>.001)throw Error('raster-placement');}

// Auch unbenutzte Objekte zählen: reines Rendering würde ein verstecktes Original übersehen.
function checkReachability(pdf:m.PDFDocument){
 const seen=new Set<number>();
 function walk(obj:m.PDFObject,depth:number){
  if(depth>90||seen.size>100000)throw Error('object-budget');
  if(obj.isIndirect()){const id=obj.asIndirect();if(seen.has(id))return;seen.add(id);walk(obj.resolve(),depth+1);return;}
  if(obj.isDictionary()||obj.isArray())obj.forEach(v=>walk(v,depth+1));
 }
 walk(pdf.getTrailer(),0);
 for(let i=1;i<pdf.countObjects();i++)if(!seen.has(i))throw Error('orphan-object');
}

// Unabhängige Objekt-/Pixelprüfung. Kein Aufruf des Writers oder seiner Maskierungsfunktion.
export function verifyPagePixels(bytes:Uint8Array,source:PdfDocument,state:State,regions:RemovalRegion[],signal:AbortSignal){
 const pdf=m.Document.openDocument(bytes,'application/pdf') as m.PDFDocument;
 try{
  {
   if(pdf.wasRepaired()||pdf.countVersions()!==1)throw Error('pdf-revision');
   const canonical=pdf.saveToBuffer('garbage=compact');
   try{const exact=canonical.asUint8Array();if(exact.length!==bytes.length||!exact.every((v,i)=>v===bytes[i]))throw Error('noncanonical-object-data');}finally{canonical.destroy();}
   checkReachability(pdf);const trailer=pdf.getTrailer();keys(trailer,['Size','Root']);const root=trailer.get('Root');keys(root,['Type','Pages']);
   const pages=(obj:m.PDFObject,depth:number)=>{
    if(depth>32)throw Error('page-tree');keys(obj,['Type','Parent','Count','Kids']);
    obj.get('Kids').forEach(child=>{if(child.get('Type').asName()==='Pages')pages(child,depth+1);else if(child.get('Type').asName()!=='Page')throw Error('page-tree');});
   };pages(root.get('Pages'),0);
  }
  for(const p of state.pageSupport){
   signal.throwIfAborted();
   const page=pdf.loadPage(p.page);
   try{
    const size=source.pageSize(p.page),bounds=page.getBounds();same(bounds[0],0);same(bounds[1],0);same(bounds[2],size.width);same(bounds[3],size.height);
    const geometry=source.pageGeometry?.(p.page);
    if(geometry){const obj=pdf.findPage(p.page),media=obj.getInheritable('MediaBox').asJS() as number[],crop=obj.getInheritable('CropBox').asJS() as number[]|null;
     same(obj.getInheritable('Rotate').asNumber()||0,geometry.rotation);
     if(!Array.isArray(media)||media.length!==4||crop&&(!Array.isArray(crop)||crop.length!==4))throw Error('raster-geometry');
     for(let j=0;j<4;j++){same(media[j]!,geometry.media[j]!);same((crop??media)[j]!,geometry.crop[j]!);}
    }
    const boxes=regions.filter(r=>r.page===p.page).map(r=>r.box);
    if(!p.raster){
     // Auf nativen Seiten dürfen Konturen außerhalb der Auswahl nicht verloren gehen.
     {
      const native=pdf.findPage(p.page);keys(native,['Type','Parent','Resources','Contents','MediaBox','CropBox','Rotate']);
      if(!plainTextCommands(native)||!safeContentStreams(native.get('Contents'),true)||!safeMixedFontResources(native.getInheritable('Resources')))throw Error('native-resources');
     }
     if(!source.renderPixels)throw Error('missing-pixel-renderer');
     const before=source.renderPixels(p.page,1),after=page.toPixmap(m.Matrix.identity,m.ColorSpace.DeviceRGB,false,false);
     try{const rgb=after.getPixels();if(rgb.length!==before.rgb.length)throw Error('native-size');
      for(let i=0;i<rgb.length;i++){if(Math.abs(rgb[i]!-before.rgb[i]!)<=12)continue;
       const pos=Math.floor(i/3),x=pos%before.width,y=Math.floor(pos/before.width);
       if(!boxes.some(b=>x>=b.x0-2&&x<=b.x1+2&&y>=b.y0-2&&y<=b.y1+2))throw Error('native-appearance');
      }
     }finally{after.destroy();}
     continue;
    }
    const obj=pdf.findPage(p.page),res=obj.get('Resources'),images=res.get('XObject'),img=images.get('Pixels');
    keys(obj,['Type','Resources','Parent','MediaBox','CropBox','Rotate','Contents']);keys(res,['XObject']);keys(images,['Pixels']);
    keys(img,['Type','Subtype','Width','Height','BitsPerComponent','ColorSpace','Filter','Length']);
    if(img.get('Subtype').asName()!=='Image'||img.get('ColorSpace').asName()!=='DeviceRGB'||img.get('BitsPerComponent').asNumber()!==8||
     !['','FlateDecode'].includes(img.get('Filter').asName()))throw Error('image-structure');
    const stream=obj.get('Contents');if(!safeContentStreams(stream,true))throw Error('image-program');
    const read=stream.readStream();let commands:string;try{commands=read.asString();}finally{read.destroy();}
    const tokens=commands.trim().split(/\s+/);
    if(tokens.length!==11||tokens[0]!=='q'||tokens.slice(7).join(' ')!=='cm /Pixels Do Q')throw Error('image-program');
    const matrix=tokens.slice(1,7).map(Number) as m.Matrix;
    const c=m.Matrix.concat(matrix,page.getTransform());
    [size.width,0,0,-size.height,0,size.height].forEach((v,i)=>same(c[i]!,v));
    const original=renderFrame(source,p.page),w=original.width,h=original.height;
    if(img.get('Width').asNumber()!==w||img.get('Height').asNumber()!==h)throw Error('image-dimensions');
    const mask=new Uint8Array(w*h);
    for(const b of boxes){
     if(![b.x0,b.y0,b.x1,b.y1].every(Number.isFinite)||b.x0<0||b.y0<0||b.x0>=b.x1||b.y0>=b.y1||Math.ceil(b.x1*rasterScale)>w||Math.ceil(b.y1*rasterScale)>h)throw Error('raster-placement');
     for(let y=Math.floor(b.y0*rasterScale);y<Math.ceil(b.y1*rasterScale);y++){
      mask.fill(1,y*w+Math.floor(b.x0*rasterScale),y*w+Math.ceil(b.x1*rasterScale));
     }
    }
    const decoded=img.readStream();
    try{const data=decoded.asUint8Array();
     if(data.length!==w*h*3)throw Error('image-size');
     const compressed=zlibSync(data,{level:1}),raw=img.readRawStream();
     try{const bytes=raw.asUint8Array();if(bytes.length!==compressed.length||!compressed.every((v,i)=>v===bytes[i]))throw Error('image-trailing-data');}finally{raw.destroy();}
     for(let i=0;i<data.length;i++)if(data[i] !== (mask[Math.floor(i/3)]?0:original.rgb[i]))throw Error('remaining-image');
    }finally{decoded.destroy();}
   }catch(e){throw new PdfCheckError(p.page,e);}finally{page.destroy();}
  }
 }finally{pdf.destroy();}
}

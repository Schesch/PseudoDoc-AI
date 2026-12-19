import {zlibSync} from 'fflate';
import * as m from 'mupdf';
import type {RasterFrame} from './engine';

// Zurück in die ursprüngliche PDF-Geometrie: die Pixel sind bereits beschnitten und gedreht.
export function insertRaster(output:m.PDFDocument,source:m.PDFDocument,index:number,frame:RasterFrame){
 const src=source.findPage(index),page=source.loadPage(index);
 try{
  const media=src.getInheritable('MediaBox').asJS() as m.Rect,crop=src.getInheritable('CropBox').asJS() as m.Rect|null;
  const rotate=(src.getInheritable('Rotate').asNumber()||0) as m.Rotate;
  const bounds=page.getBounds(),inverse=m.Matrix.invert(page.getTransform());
  const point=(x:number,y:number)=>[inverse[0]*x+inverse[2]*y+inverse[4],inverse[1]*x+inverse[3]*y+inverse[5]];
  const [x,y]=point(bounds[0],bounds[3]) as [number,number];
  const right=point(bounds[2],bounds[3]),top=point(bounds[0],bounds[1]);
  const matrix=[right[0]!-x,right[1]!-y,top[0]!-x,top[1]!-y,x,y];
  if(!matrix.every(Number.isFinite)||!media||![0,90,180,270].includes(rotate))throw Error('raster-geometry');
  const img=output.addRawStream(zlibSync(frame.rgb,{level:1}),{Filter:'FlateDecode',Type:'XObject',Subtype:'Image',Width:frame.width,Height:frame.height,BitsPerComponent:8,ColorSpace:'DeviceRGB'});
  try{
   const target=output.addPage(media,rotate,{XObject:{Pixels:img}},'q '+matrix.map(v=>Number(v.toFixed(6))).join(' ')+' cm /Pixels Do Q');
   try{if(crop)target.put('CropBox',crop);output.insertPage(-1,target);}finally{target.destroy();}
  }finally{img.destroy();}
 }finally{page.destroy();src.destroy();}
}

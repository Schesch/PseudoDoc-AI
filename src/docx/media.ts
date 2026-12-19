import {zlibSync} from 'fflate';
import {inspectPng} from './png-header';
import {imageWorkspace,pngRows,reserve,type ImageJob} from './png-rows';
import {crc32} from './zip';
import {assertDocx,DocxError,type PixelImage} from './types';

const pngSignature=[137,80,78,71,13,10,26,10];
function checkOrientation(tiff:Uint8Array){
 const d=new DataView(tiff.buffer,tiff.byteOffset,tiff.length);assertDocx(tiff.length>=8,'docxMedia');
 const order=d.getUint16(0),le=order===0x4949;assertDocx(le||order===0x4d4d,'docxMedia');assertDocx(d.getUint16(2,le)===42,'docxMedia');
 const at=d.getUint32(4,le);assertDocx(at+2<=tiff.length,'docxMedia');const count=d.getUint16(at,le);assertDocx(at+2+12*count<=tiff.length,'docxMedia');
 for(let i=0;i<count;i++){
  const pos=at+2+12*i;if(d.getUint16(pos,le)===0x0112)assertDocx(d.getUint16(pos+2,le)===3&&d.getUint32(pos+4,le)===1&&d.getUint16(pos+8,le)===1,'docxGeometry');
 }
}
function inspectMedia(bytes:Uint8Array,type:string){
 if(type==='image/png')return inspectPng(bytes,checkOrientation);
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
 assertDocx(type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216,'docxMedia');
 let size:readonly[number,number]|undefined;
 for(let i=2;i<bytes.length;){
  assertDocx(bytes[i++]===255,'docxMedia');while(bytes[i]===255)i++;
  const marker=bytes[i++]!;if(marker===0xda)break;
  assertDocx(i+2<=bytes.length,'docxMedia');const n=d.getUint16(i);
  assertDocx(n>=2&&i+n<=bytes.length,'docxMedia');
  if(marker===0xe1&&n>=8&&d.getUint32(i+2)===0x45786966&&d.getUint16(i+6)===0)checkOrientation(bytes.subarray(i+8,i+n));
  if([0xc0,0xc1,0xc2].includes(marker)){assertDocx(!size&&n>=8&&bytes[i+2]===8,'docxMedia');size=[d.getUint16(i+5),d.getUint16(i+3)];}
  i+=n;
 }
 assertDocx(size,'docxMedia');return {width:size[0],height:size[1],profile:0,stream:false};
}
export function dimensions(bytes:Uint8Array,type:string){
 const {width,height}=inspectMedia(bytes,type);return [width,height] as const;
}
let codecsAvailable=true;
export function disableImageCodecs(){codecsAvailable=false;}
export async function decodeMedia(bytes:Uint8Array,type:string,job?:ImageJob,available=imageWorkspace):Promise<PixelImage>{
 assertDocx(codecsAvailable,'docxMedia');
 const {width:w,height:h,stream,profile}=inspectMedia(bytes,type);assertDocx(w>0&&h>0,'docxMedia');
 const view=job??{width:w,height:h,crop:{x:0,y:0,width:w,height:h}};
 let img:ImageBitmap|undefined,clip:ImageBitmap|undefined,canvas:OffscreenCanvas|undefined;
 try{
  if(stream)return pngRows(bytes,view,available);
  // Andere PNG-Varianten/JPEG benötigen einen Browserdecoder. Vor dessen Aufruf
  // Decoder, Arbeitsfläche und Zielpuffer zusammen reservieren.
  reserve(w*h*8+view.width*view.height*12+2*profile,available);
  img=await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>],{type}),{imageOrientation:'none',colorSpaceConversion:'default'});
  assertDocx(img.width===w&&img.height===h,'docxGeometry');
  canvas=new OffscreenCanvas(view.width,view.height);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});assertDocx(ctx,'docxMedia');
  const c=view.crop;
  // Vor dem Skalieren physisch zuschneiden. Interpolation darf keine versteckten
  // Nachbarpixel jenseits der gewählten Grenze in das neue Bild einmischen.
  if(c.x||c.y||c.width!==w||c.height!==h)clip=await createImageBitmap(img,c.x,c.y,c.width,c.height);
  ctx.drawImage(clip??img,0,0,view.width,view.height);
  const pixels=ctx.getImageData(0,0,view.width,view.height);
  for(let i=0;i<pixels.data.length;i+=4)if(!pixels.data[i+3])pixels.data.fill(0,i,i+3);
  return {width:view.width,height:view.height,rgba:new Uint8Array(pixels.data.buffer)};
 }catch(e){if(e instanceof DocxError)throw e;throw new DocxError(e instanceof RangeError?'docxImageMemory':'docxMedia');}
 finally{clip?.close();img?.close();if(canvas)canvas.width=canvas.height=0;}
}
function chunk(type:string,data:Uint8Array){
 const out=new Uint8Array(data.length+12),d=new DataView(out.buffer);
 d.setUint32(0,data.length);out.set(new TextEncoder().encode(type),4);out.set(data,8);d.setUint32(out.length-4,crc32(out.subarray(4,-4)));return out;
}
export function encodePixels({width,height,rgba}:PixelImage){
 const ihdr=new Uint8Array(13),d=new DataView(ihdr.buffer);d.setUint32(0,width);d.setUint32(4,height);ihdr[8]=8;ihdr[9]=6;
 const stride=width*4+1,raw=new Uint8Array(stride*height);
 for(let y=0;y<height;y++)raw.set(rgba.subarray(y*width*4,(y+1)*width*4),y*stride+1);
 const chunks=[Uint8Array.from(pngSignature),chunk('IHDR',ihdr),chunk('IDAT',zlibSync(raw)),chunk('IEND',new Uint8Array())];
 const out=new Uint8Array(chunks.reduce((sum,c)=>sum+c.length,0));let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}

// Die Browser-Codecs vor der ersten Datei einmal tatsächlich dekodieren (auch im Word-Worker).
export async function warmImageCodecs(){
 const canvas=new OffscreenCanvas(2,2),ctx=canvas.getContext('2d');
 assertDocx(ctx,'docxMedia');ctx.fillRect(0,0,2,2);
 for(const type of ['image/png','image/jpeg']){
  const probe=await canvas.convertToBlob({type});
  await decodeMedia(new Uint8Array(await probe.arrayBuffer()),type);
 }
}

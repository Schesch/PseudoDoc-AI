import {Unzlib} from 'fflate';
import {assertDocx,type PixelImage} from './types';

export interface Crop {x:number;y:number;width:number;height:number}
export interface ImageJob {width:number;height:number;crop:Crop}
export const imageWorkspace=192*1024*1024;
export function reserve(bytes:number,available:number){
 assertDocx(Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=available,'docxImageMemory');
}
function paeth(a:number,b:number,c:number){
 const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);
 return da<=db&&da<=dc?a:db<=dc?b:c;
}
// RGB/RGBA-PNG: nur zwei Originalzeilen halten und direkt in das sichtbare Format
// mitteln. Auch große, stark komprimierte Briefbögen brauchen kein Vollbild im RAM.
export function pngRows(bytes:Uint8Array,job:ImageJob,available:number):PixelImage{
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const width=dv.getUint32(16),height=dv.getUint32(20),channels=bytes[25]===6?4:3;
 const {crop,width:outW,height:outH}=job;
 reserve(2*(width*channels+1)+outW*48+outW*outH*4+2*1024*1024,available);
 let row=new Uint8Array(1+width*channels),previous=new Uint8Array(row.length);
 const rgba=new Uint8Array(outW*outH*4),sums=new Float64Array(outW*5);
 let y=0,offset=0,outputY=0,ended=false,adlerA=1,adlerB=0;
 const finishLine=()=>{
  for(let x=0;x<outW;x++){
   const s=x*5,d=(outputY*outW+x)*4,alpha=sums[s+3]!,count=sums[s+4]!;
   assertDocx(count>0,'docxMedia');
   rgba[d+3]=Math.round(alpha/count);
   if(rgba[d+3])for(let c=0;c<3;c++)rgba[d+c]=Math.round(sums[s+c]!/alpha);
  }
  sums.fill(0);outputY++;
 };
 const stream=new Unzlib((chunk,final)=>{
  for(let i=0;i<chunk.length;i++){
   const byte=chunk[i]!;adlerA+=byte;adlerB+=adlerA;if(i%4096===4095){adlerA%=65521;adlerB%=65521;}
   assertDocx(y<height,'docxMedia');row[offset++]=byte;
   if(offset!==row.length)continue;
   const filter=row[0]!;assertDocx(filter<=4,'docxMedia');
   for(let k=1;k<row.length;k++){
    const left=k>channels?row[k-channels]!:0,above=previous[k]!,diag=k>channels?previous[k-channels]!:0;
    if(filter)row[k]=row[k]!+(filter===1?left:filter===2?above:filter===3?Math.floor((left+above)/2):paeth(left,above,diag));
   }
   if(y>=crop.y&&y<crop.y+crop.height){
    const destY=Math.floor((y-crop.y)*outH/crop.height);if(destY!==outputY)finishLine();
    for(let x=0;x<crop.width;x++){
     const k=1+(crop.x+x)*channels,s=Math.floor(x*outW/crop.width)*5,alpha=channels===4?row[k+3]!:255;
     for(let c=0;c<3;c++)sums[s+c]=sums[s+c]!+alpha*row[k+c]!;
     sums[s+3]=sums[s+3]!+alpha;sums[s+4]=sums[s+4]!+1;
    }
   }
   const swap=previous;previous=row;row=swap;y++;offset=0;
  }
  adlerA%=65521;adlerB%=65521;
  if(final){assertDocx(offset===0&&y===height,'docxMedia');finishLine();ended=true;}
 });
 let sum=0;
 for(let at=8;at<bytes.length;){
  const size=dv.getUint32(at),type=dv.getUint32(at+4),part=bytes.subarray(at+8,at+8+size);
  if(type===0x49444154){
   for(let i=0;i<size;i+=256)stream.push(part.subarray(i,i+256));
   for(const b of part.subarray(Math.max(0,size-4)))sum=(sum<<8|b)>>>0;
  }
  at+=12+size;
  if(type===0x49454e44)stream.push(new Uint8Array(),true);
 }
 assertDocx(ended&&outputY===outH&&sum===((adlerB<<16|adlerA)>>>0),'docxMedia');
 return {width:outW,height:outH,rgba};
}

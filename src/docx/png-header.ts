import {Unzlib} from 'fflate';
import {assertDocx,DOCX_LIMITS} from './types';
import {crc32} from './zip';

const signature=[137,80,78,71,13,10,26,10];
const depths:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
const code=(bytes:Uint8Array)=>String.fromCharCode(...bytes);
const valid=(condition:unknown)=>assertDocx(condition,'docxMedia');

// Ein komprimierter iCCP-Chunk darf dem nativen Decoder kein beliebig großes Profil
// ankündigen. Header, Prüfsumme und Tagbereiche vor der Farbumrechnung kontrollieren.
function profileBytes(chunk:Uint8Array,color:number){
 const end=chunk.indexOf(0);
 valid(end>0&&end<80&&chunk[end+1]===0&&chunk.length>=end+8);
 const packed=chunk.subarray(end+2),prefix=new Uint8Array(4);
 let length=0,raw:Uint8Array|undefined,a=1,b=0;
 const stream=new Unzlib((data)=>{
  const offset=length;length+=data.length;valid(length<=DOCX_LIMITS.part);
  if(!raw){
   const n=Math.min(data.length,4-offset);prefix.set(data.subarray(0,n),offset);
   if(length>=4){
    const declared=new DataView(prefix.buffer).getUint32(0);valid(declared>=132&&declared<=DOCX_LIMITS.part);
    raw=new Uint8Array(declared);raw.set(prefix);valid(length<=declared);raw.set(data.subarray(n),4);
   }
  }else{valid(length<=raw.length);raw.set(data,offset);}
  for(const byte of data){a=(a+byte)%65521;b=(b+a)%65521;}
 });
 for(let i=0;i<packed.length;i+=256)stream.push(packed.subarray(i,i+256),i+256>=packed.length);
 assertDocx(raw&&length===raw.length&&code(raw.subarray(36,40))==='acsp','docxMedia');
 const expected=new DataView(packed.buffer,packed.byteOffset,packed.byteLength).getUint32(packed.length-4);
 valid(expected===((b<<16|a)>>>0));
 const view=new DataView(raw.buffer),tags=view.getUint32(128),tableEnd=132+12*tags;
 valid([2,4].includes(raw[8]!)&&code(raw.subarray(16,20))===(color===0||color===4?'GRAY':'RGB '));
 valid(['XYZ ','Lab '].includes(code(raw.subarray(20,24)))&&view.getUint32(64)<=3&&tags>0&&tableEnd<=length);
 for(let i=132;i<tableEnd;i+=12){
  const start=view.getUint32(i+4),size=view.getUint32(i+8);valid(start>=tableEnd&&start%4===0&&size>=8&&start+size<=length);
 }
 return length;
}

export function inspectPng(bytes:Uint8Array,checkOrientation:(tiff:Uint8Array)=>void){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 valid(bytes.length>=33&&signature.every((v,i)=>bytes[i]===v)&&d.getUint32(8)===13&&code(bytes.subarray(12,16))==='IHDR');
 const width=d.getUint32(16),height=d.getUint32(20),depth=bytes[24]!,color=bytes[25]!;
 valid(width>0&&height>0&&depths[color]?.includes(depth)&&bytes[26]===0&&bytes[27]===0&&bytes[28]!<=1);
 let image=false,closed=false,end=false,palette=0,gamma=false,chroma=false,srgb=false,profile=0,alpha=false;
 for(let i=8;i<bytes.length;){
  valid(i+12<=bytes.length);const size=d.getUint32(i),type=code(bytes.subarray(i+4,i+8)),next=i+12+size;
  valid(next<=bytes.length&&crc32(bytes.subarray(i+4,next-4))===d.getUint32(next-4));
  const part=bytes.subarray(i+8,next-4);valid(/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type));
  if(type!=='IDAT'&&image)closed=true;
  switch(type){
   case 'IHDR':valid(i===8);break;
   case 'PLTE':valid(!palette&&!image&&![0,4].includes(color)&&size>0&&size<=768&&size%3===0&&(color!==3||size/3<=2**depth));palette=size/3;break;
   case 'IDAT':valid(!closed&&(color!==3||palette));image=true;break;
   case 'IEND':valid(image&&size===0&&next===bytes.length);end=true;break;
   case 'iCCP':valid(!image&&!palette&&!srgb&&!profile);profile=profileBytes(part,color);break;
   case 'sRGB':valid(!image&&!palette&&!srgb&&!profile&&size===1&&part[0]!<=3);srgb=true;break;
   case 'gAMA':valid(!image&&!palette&&!gamma&&size===4&&d.getUint32(i+8)>0);gamma=true;break;
   case 'cHRM':valid(!image&&!palette&&!chroma&&size===32);chroma=true;break;
   case 'tRNS':valid(!image&&!alpha&&(color===0&&size===2||color===2&&size===6||color===3&&palette&&size>0&&size<=palette));alpha=true;break;
   case 'eXIf':checkOrientation(part);break;
   case 'acTL':case 'fcTL':case 'fdAT':case 'cICP':case 'mDCV':case 'cLLI':valid(false);break;
   default:valid(type[0]!==type[0]!.toUpperCase()); // Unbekannter kritischer Chunk.
  }
  i=next;
 }
 valid(end);
 return {width,height,profile,stream:depth===8&&[2,6].includes(color)&&bytes[28]===0&&!alpha&&!profile&&!gamma&&!chroma};
}

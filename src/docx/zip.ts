import {Inflate} from 'fflate';
import {DOCX_LIMITS as L,assertDocx,pause} from './types';
const decoder=new TextDecoder('utf-8',{fatal:true});
export function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
/** Metadaten zuerst; tatsächlicher Ausstoß wird während jedes kleinen Inflate-Schritts begrenzt. */
export async function readWordZip(bytes:Uint8Array,signal:AbortSignal):Promise<Map<string,Uint8Array>> {
 const started=performance.now();const check=()=>{signal.throwIfAborted();assertDocx(performance.now()-started<L.ms,'docxResources');};
 assertDocx(bytes.length>=22&&bytes.length<=L.file,'docxResources');const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u16=(p:number)=>d.getUint16(p,true),u32=(p:number)=>d.getUint32(p,true);
 let end=bytes.length-22;while(end>=Math.max(0,bytes.length-65557)&&u32(end)!==0x06054b50)end--;
 assertDocx(end>=0&&u32(end)===0x06054b50&&u16(end+4)===0&&u16(end+6)===0&&end+22+u16(end+20)===bytes.length);
 const count=u16(end+10),cd=u32(end+16);assertDocx(count===u16(end+8)&&count>0&&cd+u32(end+12)===end);assertDocx(count<=L.entries,'docxResources');
 const entries:{name:string;method:number;size:number;compressed:number;offset:number;crc:number;flags:number}[]=[];const names=new Set<string>();let p=cd,total=0;
 for(let i=0;i<count;i++){
  check();assertDocx(p+46<=end&&u32(p)===0x02014b50);const n=u16(p+28),x=u16(p+30),c=u16(p+32),flags=u16(p+8),method=u16(p+10),size=u32(p+24),compressed=u32(p+20),offset=u32(p+42);
  assertDocx(p+46+n+x+c<=end&&u16(p+34)===0);const name=decoder.decode(bytes.subarray(p+46,p+46+n));
  assertDocx(name.length>0&&name.length<=240&&!/[%\\\x00-\x1f:]/.test(name)&&!name.startsWith('/')&&!name.split('/').some(s=>s==='.'||s==='..')&&!names.has(name.toLowerCase()));names.add(name.toLowerCase());
  assertDocx(!(flags&0x2041),'docxEncrypted');
  assertDocx((method===0||method===8)&&(flags&~(method===8?0x80e:0x808))===0,'docxCompression');assertDocx(size<=L.part&&size<=Math.max(1,compressed)*L.ratio&&(total+=size)<=L.total,'docxResources');
  entries.push({name,method,size,compressed,offset,crc:u32(p+16),flags});p+=46+n+x+c;
 }
 assertDocx(p===end);const result=new Map<string,Uint8Array>();let localEnd=0,actualTotal=0;
 for(const e of entries.sort((a,b)=>a.offset-b.offset)){
  check();const o=e.offset;assertDocx(o===localEnd&&o+30<=cd&&u32(o)===0x04034b50&&u16(o+6)===e.flags&&u16(o+8)===e.method);
  const n=u16(o+26),x=u16(o+28),data=o+30+n+x;assertDocx(data+e.compressed<=cd&&decoder.decode(bytes.subarray(o+30,o+30+n))===e.name);
  if(!(e.flags&8))assertDocx(u32(o+18)===e.compressed&&u32(o+22)===e.size&&u32(o+14)===e.crc);
  if(e.flags&8)assertDocx((u32(o+18)===0||u32(o+18)===e.compressed)&&(u32(o+22)===0||u32(o+22)===e.size)&&(u32(o+14)===0||u32(o+14)===e.crc));
  localEnd=data+e.compressed;if(e.flags&8){const signed=u32(localEnd)===0x08074b50;if(signed)localEnd+=4;assertDocx(localEnd+12<=cd&&u32(localEnd)===e.crc&&u32(localEnd+4)===e.compressed&&u32(localEnd+8)===e.size);localEnd+=12;}
  const parts:Uint8Array[]=[];let actual=0;const receive=(chunk:Uint8Array)=>{actual+=chunk.length;actualTotal+=chunk.length;assertDocx(actual<=e.size&&actual<=L.part&&actualTotal<=L.total,'docxResources');parts.push(chunk.slice());};
  if(e.method===0){assertDocx(e.size===e.compressed);receive(bytes.subarray(data,data+e.size));}
  else{const inflater=new Inflate(receive);for(let at=0;at<e.compressed;at+=1024){check();inflater.push(bytes.subarray(data+at,data+Math.min(at+1024,e.compressed)),at+1024>=e.compressed);await pause();}}
  assertDocx(actual===e.size);const output=new Uint8Array(actual);let at=0;for(const chunk of parts){output.set(chunk,at);at+=chunk.length;}assertDocx(crc32(output)===e.crc);
  if(e.name.endsWith('/'))assertDocx(e.size===0);else result.set(e.name,output);
  await pause();
 }
 assertDocx(localEnd===cd);return result;
}

import {Unzlib} from 'fflate';
import type {PDFObject} from 'mupdf';

// Begrenzte PDF-Grammatik für Textseiten. Nutzdaten sind ausschließlich Operanden wirklicher
// Textausgaben. Marked Content, Inline-Bilder, Kommentare, fremde Operatoren und überschüssige
// Operanden können sonst beliebige unsichtbare Daten in einem scheinbar reinen Textstrom tragen.
type Token='number'|'string'|'font'|'array'|'begin';
const zero=new Set(['BT','ET','q','Q','T*','h','f','f*','n']);
const numeric:Record<string,number>={cm:6,Tm:6,Td:2,TD:2,TL:1,Tc:1,Tw:1,Tz:1,Ts:1,Tr:1,g:1,G:1,rg:3,RG:3,m:2,l:2,re:4,w:1};
export function canonicalCommands(input:string,fonts:PDFObject):boolean{
 const lexer=/[\x00\t\n\f\r ]+|\/[A-Za-z0-9._+-]+|[+-]?(?:\d+(?:\.\d*)?|\.\d+)|\[|\]|<[0-9A-Fa-f\s]*>|\(|[A-Za-z*'"]+/y;
 const stack:Token[]=[],numbers:number[]=[];let lastNumber=0,at=0,inText=false,graphics=0;
 while(at<input.length){
  lexer.lastIndex=at;const match=lexer.exec(input);if(!match)return false;const v=match[0];at=lexer.lastIndex;
  if(/^[\x00\t\n\f\r ]/.test(v))continue;
  if(v==='('){let depth=1;while(depth&&at<input.length){const c=input[at++]!;if(c==='\\'){if(at===input.length)return false;at++;}else if(c==='(')depth++;else if(c===')')depth--;}
   if(depth)return false;stack.push('string');continue;
  }
  if(v[0]==='<'){stack.push('string');continue;}
  if(v[0]==='/'){if(fonts.get(v.slice(1)).isNull())return false;stack.push('font');continue;}
  if(/^[+.\d-]/.test(v)){lastNumber=Number(v);if(!Number.isFinite(lastNumber))return false;numbers.push(lastNumber);stack.push('number');continue;}
  if(v==='['){if(stack.length)return false;stack.push('begin');continue;}
  if(v===']'){if(stack[0]!=='begin'||stack.slice(1).some(t=>t!=='number'&&t!=='string'))return false;stack.splice(0,stack.length,'array');continue;}
  if(v==='BT'){if(inText)return false;inText=true;}
  if(v==='ET'){if(!inText)return false;inText=false;}
  if(v==='q')graphics++;if(v==='Q'&&--graphics<0)return false;
  if(v==='Tm'||v==='cm'){
   const [a,b,c,d]=numbers;if(numbers.length!==6||Math.abs(a!*d!-b!*c!)<.0001*Math.max(1,Math.hypot(a!,b!),Math.hypot(c!,d!)))return false;
  }
  if(v==='Tr'&&lastNumber!==0||v==='Tz'&&Math.abs(lastNumber)<1)return false;
  if(zero.has(v)){if(stack.length)return false;}
  else if(Object.hasOwn(numeric,v)){if(stack.length!==numeric[v]||stack.some(t=>t!=='number'))return false;}
  else if(v==='Tf'){if(!inText||lastNumber<1||stack.join()!=='font,number')return false;}
  else if(v==='Tj'||v==="'"){if(!inText||stack.join()!=='string')return false;}
  else if(v==='TJ'){if(!inText||stack.join()!=='array')return false;}
  else if(v==='"'){if(!inText||stack.join()!=='number,number,string')return false;}
  else return false;
  stack.length=0;numbers.length=0;
 }
 return !inText&&graphics===0&&!stack.length;
}
// Vor einer nativen Freigabe nur kleine Dekodierketten untersuchen. Auch bei gefälschten
// Längen den tatsächlichen Inflate-Ausstoß begrenzen, bevor ein großer Puffer entsteht.
function limitedStream(stream:PDFObject,budget:number):Uint8Array|null{
 if(budget<=0||stream.get('Length').asNumber()>1_000_000)return null;
 const filter=stream.get('Filter'),filters=filter.isArray()?Array.from({length:Math.min(filter.length,4)},(_,i)=>filter.get(i).asName()):filter.isNull()?[]:[filter.asName()];
 if(filters.length>3)return null;
 const raw=stream.readRawStream();
 try{
  let data:Uint8Array=new Uint8Array(raw.asUint8Array());
  for(const filter of filters){
   if(filter==='ASCII85Decode'){
    const text=new TextDecoder('ascii').decode(data).replace(/[\x00\t\n\f\r ]/g,'');
    if(!text.endsWith('~>'))return null;
    const out:number[]=[];let word=0,length=0;
    function flush(count:number){for(let n=0;n<count;n++)out.push(Math.floor(word/2**(24-8*n))%256);word=0;length=0;}
    for(const c of text.slice(0,-2)){
     if(out.length>budget)return null;
     if(c==='z'&&!length){out.push(0,0,0,0);continue;}
     const digit=c.charCodeAt(0)-33;if(digit<0||digit>84)return null;
     word=word*85+digit;length++;if(word>0xffffffff)return null;
     if(length===5)flush(4);
    }
    if(length===1)return null;
    if(length){const n=length-1;while(length++<5)word=word*85+84;flush(n);}
    data=Uint8Array.from(out);
   }else if(filter==='FlateDecode'){
    const parts:Uint8Array[]=[];let size=0;
    const inflate=new Unzlib(chunk=>{size+=chunk.length;if(size>budget)throw Error('native-stream-budget');parts.push(chunk.slice());});
    for(let i=0;i<data.length;i+=512)inflate.push(data.subarray(i,i+512),i+512>=data.length);
    data=new Uint8Array(size);let at=0;for(const part of parts){data.set(part,at);at+=part.length;}
   }else return null;
   if(data.length>budget)return null;
  }
  return data.length<=budget?data:null;
 }catch{return null;}finally{raw.destroy();}
}
export function plainTextCommands(page:PDFObject){
 const contents=page.get('Contents'),streams=contents.isArray()?Array.from({length:contents.length},(_,i)=>contents.get(i)):[contents];
 if(streams.length>128)return false;
 let text='';
 for(const stream of streams){
  if(!stream.isStream()||stream.get('Length').asNumber()>1_000_000)return false;
  const bytes=limitedStream(stream,2_000_000-text.length);if(!bytes)return false;
  text+=new TextDecoder('latin1').decode(bytes)+'\n';
 }
 return canonicalCommands(text,page.getInheritable('Resources').get('Font'));
}

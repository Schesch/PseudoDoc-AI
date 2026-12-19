import {warmImageCodecs,disableImageCodecs} from '../docx/media';
import type {GraphicChoices} from '../graphics/review';
import {WordSession} from '../docx/session';
import {DocxError,type WordMark} from '../docx/types';
const session=new WordSession();
self.onmessage=async({data}:{data:{id:number;type:string;bytes?:Uint8Array;marks?:WordMark[];choices?:GraphicChoices;version?:number}})=>{
 if(data.type==='clear'){session.clear();return;}
 try{
  const signal=new AbortController().signal;
  if(data.type==='open'){const result=await session.open(data.bytes!,signal);self.postMessage({id:data.id,...result});}
  else if(data.type==='export'){const bytes=await session.export(data.marks!,data.version!,signal,data.choices);self.postMessage({id:data.id,bytes},{transfer:[bytes.buffer as ArrayBuffer]});}
 }catch(error){self.postMessage({id:data.id,error:error instanceof DocxError?error.code:data.type==='export'?'docxVerify':'docxInvalid'});}
};
void warmImageCodecs().then(
 ()=>self.postMessage({ready:true}),
 ()=>{disableImageCodecs();self.postMessage({ready:true});},
);

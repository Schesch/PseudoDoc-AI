import type {GraphicChoices} from '../graphics/review';
import {DocxError,DOCX_LIMITS,type WordDocument,type WordMark,type DocxCode} from './types';
export class DocxClient {
 private worker=new Worker(new URL('../workers/docx.worker.ts',import.meta.url),{type:'module'});
 private sequence=0;private version=0;private pending=new Map<number,{resolve:(value:any)=>void;reject:(reason:Error)=>void;finish:()=>void}>();
 private readonly lifetime=new AbortController();
 get stopped(){return this.lifetime.signal;}
 get available(){return !this.stopped.aborted;}
 readonly ready:Promise<void>;
 constructor(){this.ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.terminate();reject(new DocxError('docxResources'));},15_000);this.worker.onmessage=({data})=>{if(data.ready){clearTimeout(timer);resolve();return;}const job=this.pending.get(data.id);if(!job)return;job.finish();if(data.error)job.reject(new DocxError(data.error));else job.resolve(data);};this.worker.onerror=()=>{clearTimeout(timer);this.terminate();reject(new DocxError('docxInvalid'));};});}
 private request<T>(data:Record<string,unknown>,signal:AbortSignal):Promise<T>{
  signal.throwIfAborted();if(!this.available)return Promise.reject(new DocxError('docxInvalid'));const id=++this.sequence;
  return new Promise((resolve,reject)=>{const abort=()=>this.terminate();const timer=setTimeout(()=>this.terminate('docxResources'),DOCX_LIMITS.ms);const finish=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);this.pending.delete(id);};this.pending.set(id,{resolve,reject,finish});signal.addEventListener('abort',abort,{once:true});this.worker.postMessage({...data,id});});
 }
 async open(bytes:Uint8Array,signal:AbortSignal){const result=await this.request<{document:WordDocument;version:number}>({type:'open',bytes},signal);this.version=result.version;return result.document;}
 async export(marks:WordMark[],signal:AbortSignal,choices:GraphicChoices={}){const result=await this.request<{bytes:Uint8Array}>({type:'export',marks,choices,version:this.version},signal);return result.bytes;}
 clear(){if(this.available)this.worker.postMessage({type:'clear'});}
 terminate(code:DocxCode='docxInvalid'){if(!this.available)return;this.lifetime.abort();this.worker.terminate();for(const job of [...this.pending.values()]){job.finish();job.reject(new DocxError(code));}}
}

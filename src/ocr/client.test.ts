import {afterEach, expect, it, vi} from 'vitest';
import {OcrClient} from './client';

afterEach(()=>vi.unstubAllGlobals());

it.each(['blank','unlink','success'])('verwendet den OCR-Worker nur nach vollständigem Aufräumen erneut (%s)', async outcome=>{
  const terminate=vi.fn(), calls:string[]=[];
  class WorkerStub {
    terminate=terminate;
    onmessage!: (event:{data:{jobId:string;status:string;data:object}})=>void;
    postMessage({jobId,action,payload}:{jobId:string;action:string;payload:{output?:{text:boolean}}}){
      const step=action==='FS'?'unlink':action==='recognize'&&!payload.output?.text?'blank':action;
      calls.push(step);
      queueMicrotask(()=>this.onmessage({data:{jobId,status:step===outcome?'reject':'resolve',data:{}}}));
    }
  }
  vi.stubGlobal('Worker',WorkerStub);
  vi.stubGlobal('location',{origin:'http://localhost'});
  vi.stubGlobal('caches',{open:async()=>({match:async()=>new Response(new Uint8Array(1))})});
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({fillRect(){}}),toBlob:(cb:(b:Blob)=>void)=>cb(new Blob())})});
  const client=new OcrClient();
  await client.ready;
  const run=()=>client.recognize(new Uint8Array([1]));
  if(outcome==='success'){
    await run();await run();
    expect(calls.slice(-6)).toEqual(['recognize','blank','unlink','recognize','blank','unlink']);
    expect(client.available).toBe(true);
    expect(terminate).not.toHaveBeenCalled();
  }else{
    await expect(run()).rejects.toThrow();
    expect(client.available).toBe(false);
    expect(terminate).toHaveBeenCalledOnce();
    const count=calls.length;
    await expect(run()).rejects.toThrow();
    expect(calls).toHaveLength(count);
  }
  expect(client.busy).toBe(false);
});

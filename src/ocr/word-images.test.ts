import {afterEach,expect,it,vi} from 'vitest';
import {wordImageAnalysis} from './word-images';
import type {OcrClient} from './client';
import type {WordImage} from '../docx/types';
import type {Span} from '../core/types';
afterEach(()=>vi.unstubAllGlobals());
it.each(['F','IF'])('begrenzt eine ursprüngliche Wortbox nicht auf ein anderes Vorkommen (%s)',async(second)=>{
 const width=160,height=125,rgba=new Uint8Array(width*height*4).fill(255);
 for(let y=5;y<115;y++)for(let x=5;x<115;x++)if(Math.hypot(x-60,y-60)<47)rgba.set([30,130,150,255],4*(y*width+x));
 for(let y=48;y<65;y++)for(let x=54;x<62;x++)rgba.set([255,255,255,255],4*(y*width+x));
 const canvas={getContext:()=>({createImageData:()=>({data:new Uint8ClampedArray(rgba.length)}),putImageData:()=>{}}),toBlob:(callback:(b:Blob)=>void)=>callback(new Blob(['synthetisch']))};
 vi.stubGlobal('document',{createElement:()=>canvas});
 const row=(text:string,x0:number,x1:number)=>({confidence:96,blocks:[{paragraphs:[{lines:[{words:[{text,bbox:{x0,y0:46,x1,y1:69},confidence:96}]}]}]}]});
 const recognize=vi.fn().mockResolvedValueOnce(row('IF',53,109)).mockResolvedValue(row(second,107,125));
 const detect=async(text:string):Promise<Span[]>=>text.trim()==='IF'?[{text:'IF',start:0,end:2,type:'PERSON',source:'ner',confidence:1}]:[];
 const marks=await wordImageAnalysis({recognize} as unknown as OcrClient,detect,new AbortController().signal)({id:'image1',width,height,rgba} as WordImage);
 expect(marks.some(r=>r.reason==='sensitive'&&r.box.x0<=53&&r.box.x1>=109)).toBe(true);
});

it.each([1,3])('prüft %s helle Glyphen im Word-Emblem ohne OCR-Beleg',async letters=>{
 const width=160,height=120,rgba=new Uint8Array(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(Math.hypot(x-80,y-60)<48)rgba.set([30,130,150,255],4*(y*width+x));
 for(let n=0;n<letters;n++)for(let y=50;y<70;y++)for(let x=55+16*n;x<67+16*n;x++)if(x<58+16*n||x>=64+16*n||y>=58&&y<62)rgba.set([255,255,255,255],4*(y*width+x));
 const original=rgba.slice();
 vi.stubGlobal('document',{createElement:()=>({getContext:()=>({createImageData:()=>({data:new Uint8ClampedArray(rgba.length)}),putImageData:()=>{}}),toBlob:(cb:(b:Blob)=>void)=>cb(new Blob(['synthetisch']))})});
 const regions=await wordImageAnalysis({recognize:async()=>({confidence:100,blocks:[]})} as unknown as OcrClient,async()=>[],new AbortController().signal)({id:'negative',width,height,rgba} as WordImage);
 const text=regions.filter(r=>r.uncertain);expect(text.length).toBe(letters===3?1:0);
 if(letters===3){expect(text[0]!.kind).toBe('unreadable-text');expect(text[0]!.box.x0).toBeLessThanOrEqual(55);expect(text[0]!.box.x1).toBeGreaterThanOrEqual(99);}
 expect(rgba).toEqual(original);
});

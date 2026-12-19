import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {loadSample,isVerifiedSample} from './sample';
import {exportBlockers,initialState,reducer} from './state';
import manifest from '../generated/sample-manifest.json';
afterEach(()=>vi.unstubAllGlobals());
function resources(tamper=''){vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('fetch',vi.fn(async(path:string)=>{const bytes=new Uint8Array(readFileSync('public'+path));if(path.endsWith(tamper)&&tamper)bytes[0]=bytes[0]!^1;return new Response(bytes);}));}
describe('Vorbereitete Beispielsitzung',()=>{
 it('verifiziert alle sechs tatsächlichen Analyse- und Quellenhashes, nur deren Sitzung hebt die Modellsperre auf',async()=>{resources();for(const entry of manifest.entries){const {data,proof}=await loadSample(entry.locale as 'de',entry.format as 'pdf',new AbortController().signal);expect(isVerifiedSample(proof)).toBe(true);let s=reducer(initialState,{type:'analysing',fileName:proof.file,kind:proof.format});s=reducer(s,{type:'analysed',pageCount:data.texts.length,pageSupport:data.pageSupport,hits:data.hits,documentText:'',sample:proof});expect(exportBlockers(s)).toEqual([]);expect(s.hits.every(h=>!h.reviewed&&h.accepted)).toBe(true);expect(exportBlockers({...s,fileName:'own.pdf'})).toContain('model');expect(exportBlockers({...s,sample:{...proof}})).toContain('model');expect(exportBlockers({...s,pageSupport:[]})).toContain('unsupportedPages');expect(reducer(s,{type:'analysing',fileName:'own.pdf',kind:'pdf'}).sample).toBeNull();}});
 it.each(['kanzlei-brief-de.pdf','kanzlei-brief-de.pdf.json'])('blockiert manipulierte Ressourcen %s',async file=>{resources(file);await expect(loadSample('de','pdf',new AbortController().signal)).rejects.toThrow('sample-integrity');});
});

it('deckt jede festgeschriebene Sollstelle einschließlich aller Zwischenzeichen ab und hält alle Beträge lesbar',()=>{
 type Expected={page:number;start:number;end:number;text:string};
 const expected=JSON.parse(readFileSync('fixtures/sample-letter/expected-entities.json','utf8')) as Record<string,{redact:Expected[];visible:Expected[]}>;
 expect(Object.keys(expected).sort()).toEqual(manifest.entries.map(e=>e.file).sort());
 const errors:string[]=[];
 for(const [file,gold] of Object.entries(expected)){
  expect(gold.redact).toHaveLength(91);expect(gold.visible).toHaveLength(6);
  const data=JSON.parse(readFileSync('public/samples/'+file+'.json','utf8')) as import('./sample').PreparedAnalysis;
  const mask=data.texts.map(s=>new Uint8Array(s.length));
  for(const h of data.hits)if(h.accepted)mask[h.page]!.fill(1,h.span.start,h.span.end);
  for(const [entries,bit] of [[gold.redact,1],[gold.visible,0]] as const)for(const e of entries){
   const text=data.texts[e.page]!,part=file.endsWith('.pdf')?'Seite':'Word-Bereich';
   const at=`${file} · ${part} ${e.page+1} · ${e.start}–${e.end}`;
   if(text.slice(e.start,e.end)!==e.text)errors.push(at+' (abweichender Quelltext)');
   else if(!mask[e.page]!.subarray(e.start,e.end).every(value=>value===bit))errors.push(at+(bit?' (Lücke)':' (Betrag verdeckt)'));
  }
 }
 expect(errors).toEqual([]);
});

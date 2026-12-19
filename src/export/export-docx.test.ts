import {it,expect,vi} from 'vitest';
import {exportDocx} from './export-docx';
import {initialState,reducer,canExport,type State} from '../editor/state';
import type {DocxClient} from '../docx/client';
import {wordFixture} from '../../tests/docx-fixture';
import {readDocx} from '../docx/read';
it('verlangt vollständige technische Analyse ohne manuelle Bereichsbestätigung',async()=>{
 const doc=await readDocx(await wordFixture(),new AbortController().signal),call=vi.fn().mockResolvedValue(new Uint8Array());const client={export:call} as unknown as DocxClient;
 const state:State={...initialState,kind:'docx',status:'ready',nerStatus:'ready',pageCount:5,pageSupport:doc.sections.map((s,page)=>({page,characters:s.text.length,searchable:true,imageCoverage:0,analysable:true})),seenPages:[]};
 for(const bad of [{...state,pageSupport:state.pageSupport.slice(0,-1)},{...state,nerStatus:'failed' as const},{...state,status:'analysing' as const},{...state,warnings:['blocked']},{...state,kind:'pdf' as const},{...state,boxes:[{page:0,box:{x0:0,x1:1,y0:0,y1:1}}]}])await expect(exportDocx(doc,bad,client,new AbortController().signal)).rejects.toThrow();expect(call).not.toHaveBeenCalled();
 expect(canExport(state)).toBe(true);await exportDocx(doc,state,client,new AbortController().signal);expect(call).toHaveBeenCalledOnce();
});
it('friert Entscheidungen während der Byteprüfung ein; Schließen bleibt möglich',()=>{
 const exporting:State={...initialState,status:'exporting'};for(const action of [{type:'batch',ids:[],page:0,redact:false},{type:'undo'},{type:'redo'},{type:'addHits',hits:[]}] as const)expect(reducer(exporting,action as any)).toBe(exporting);expect(reducer(exporting,{type:'reset'}).status).toBe('idle');
});

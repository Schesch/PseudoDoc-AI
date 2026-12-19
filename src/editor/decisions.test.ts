import {describe,it,expect} from 'vitest';
import {decisions,decisionCounts} from './decisions';
import {initialState,type State} from './state';
import type {PdfDocument} from '../pdf/engine';
describe('wirksame Vorschau und Exportzählung',()=>{
 it('zählt mehrzeilige Textmasken, technische Masken und Rechtecke; sichtbare Ausnahmen nicht',()=>{
  const box={x0:10,y0:10,x1:30,y1:20},next={...box,y0:30,y1:40};
  const state:State={...initialState,status:'ready',hits:[true,false].map((accepted,i)=>({id:String(i),page:0,span:{start:i,end:i+1,text:'X',type:'PERSON',source:'ner',confidence:1},label:'X',accepted,reviewed:false})),boxes:[{page:0,box:next}],pageSupport:[{page:0,analysable:true,graphics:[{id:'g',box,uncertain:true},{id:'logo',box:next,optional:true}]} as State['pageSupport'][number]]};
  const pdf={pageSize:()=>({width:100,height:100}),spanBoxes:()=>[box,next]} as unknown as PdfDocument,rows=decisions(state,pdf,null);
  expect(rows.find(r=>r.id==='1')?.boxes).toEqual([]);
  expect(rows.find(r=>r.id==='logo')?.boxes).toEqual([]);
  expect(rows.find(r=>r.id==='g')?.position).toBe('topLeft');
  expect(decisionCounts(rows,state,null).redacted).toBe(4);
 });
});

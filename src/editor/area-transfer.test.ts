import {describe,it,expect} from 'vitest';
import {transferProblem,transferBoxes,sameArea} from './area-transfer';
import {initialState,reducer} from './state';
import type {PdfDocument,RasterFrame} from '../pdf/engine';
const box={x0:2,y0:2,x1:8,y1:8},source={page:0,box};
const doc={pageCount:()=>5,pageSize:(p:number)=>({width:p===2?30:20,height:20}),pageGeometry:(p:number)=>({media:[0,0,20,20],crop:[0,0,p===4?19:20,20],rotation:p===3?90:0})} as PdfDocument;
describe('bewusste Bereichsübertragung',()=>{
 it('sperrt Format, Drehung, Beschnitt und ungültige Rechtecke',()=>{expect(transferProblem(doc,0,1,box)).toBeNull();expect(transferProblem(doc,0,2,box)).toBe('format');expect(transferProblem(doc,0,3,box)).toBe('rotation');expect(transferProblem(doc,0,4,box)).toBe('crop');expect(transferProblem(doc,0,1,{...box,x0:-1})).toBe('geometry');expect(()=>transferBoxes(doc,source,[2],'g')).toThrow();});
 it('vergleicht nur den gewählten Bildbereich und wählt andere Tinte nicht vor',()=>{const a:RasterFrame={width:10,height:10,rgb:new Uint8Array(300).fill(255)},b={...a,rgb:a.rgb.slice()};expect(sameArea(a,b,box,1)).toBe(true);b.rgb[0]=0;expect(sameArea(a,b,box,1)).toBe(true);b.rgb[(3*10+3)*3]=0;expect(sameArea(a,b,box,1)).toBe(false);});
 it('überträgt nur explizite Seiten, ein Undo erhält die ursprüngliche Markierung',()=>{const state={...initialState,status:'ready' as const,kind:'pdf' as const,pageCount:5,boxes:[source]};const boxes=transferBoxes(doc,source,[0,1,1],'g');expect(boxes).toHaveLength(1);const changed=reducer(state,{type:'addBoxes',source:0,boxes,groupId:'g'});expect(changed.boxes.map(b=>b.page)).toEqual([0,1]);expect(changed.boxes.every(b=>b.groupId==='g')).toBe(true);expect(reducer(changed,{type:'undo'}).boxes).toEqual([source]);expect(reducer({...state,status:'exporting'},{type:'addBoxes',source:0,boxes,groupId:'g'}).boxes).toEqual([source]);});
});

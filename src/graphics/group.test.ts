import {it,expect} from 'vitest';
import {groupGraphics} from './group';
it('bündelt gleiche Grafik und Position, nicht anders aussehende oder versetzte Objekte',()=>{
 const item=(id:string,page:number,x:number,appearance='abc')=>({id,page,region:{id,optional:true,appearance,box:{x0:x,y0:10,x1:x+40,y1:50}}});
 expect(groupGraphics([item('a',0,10),item('b',1,11),item('c',2,10,'def'),item('d',3,40)]).map(g=>g.map(r=>r.id))).toEqual([['a','b'],['c'],['d']]);
});

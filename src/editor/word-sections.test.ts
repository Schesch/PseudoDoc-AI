import {expect,it} from 'vitest';
import type {WordSection} from '../docx/types';
import {areaLabel,readingOrder,repeatedTextSections,sectionSelection} from './word-sections';
function section(kind:WordSection['kind'],id:string,text='Text'):WordSection{
 return {kind,id,text,flow:[{kind:'paragraph',block:0}],blocks:[{id:id+'-0',offset:0,text,heading:false,list:false,runs:[{text}]}]};
}
it('ordnet die Lesefolge, behält die Modellindizes und erkennt identisch dargestellte Textteile',()=>{
 const parts=[section('body','main'),section('footer','footer:default'),section('header','header:default','Folgekopf'),section('footer','footer:first'),section('header','header:first','Briefkopf')];
 expect(readingOrder(parts).map(s=>s.index)).toEqual([4,0,3,2,1]);
 expect([...repeatedTextSections(parts)]).toEqual([[1,3]]);
 expect(areaLabel(parts[2]!,parts,'de')).toBe('Kopfzeile, weitere Seiten');
 expect(areaLabel(parts[1]!,parts.slice(0,2),'en')).toBe('Footer');
 parts[1]!.blocks[0]!.runs[0]!.italic=true;
 expect(repeatedTextSections(parts).size).toBe(0);
});

it('fasst bytegleiche Kopfzeilenbilder zusammen und wahrt getrennte Bildentscheidungen',()=>{
 const parts=[section('header','header:first'),section('header','header:default')];
 for(const [i,part] of parts.entries())part.blocks[0]!.runs.push({text:'\ufffc',image:{id:'image'+i,width:1,height:1,cx:9525,cy:9525,distance:[0,0,0,0],rgba:new Uint8Array([18,33,56,255])}});
 const regions=parts.map((_,i)=>[{id:'image'+i,imageId:'image'+i,optional:true,box:{x0:0,y0:0,x1:1,y1:1}}]);
 expect([...repeatedTextSections(parts)]).toEqual([[1,0]]);
 const first=sectionSelection(parts[0]!,[],regions[0]!,{});
 expect(sectionSelection(parts[1]!,[],regions[1]!,{})).toBe(first);
 expect(sectionSelection(parts[1]!,[],regions[1]!,{image1:{mode:'remove',boxes:[]}})).not.toBe(first);
 parts[1]!.blocks[0]!.runs[1]!.image!.rgba[2]=57;
 expect(repeatedTextSections(parts).size).toBe(0);
});

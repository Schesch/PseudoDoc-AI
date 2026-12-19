import type {Hit,State} from './state';
import type {PdfDocument} from '../pdf/engine';
import type {WordDocument} from '../docx/types';
import {validateMarks} from '../docx/write';
import {findText,normalizedText} from './text-groups';
export function searchHits(query:string,state:State,pdf:PdfDocument|null,word:WordDocument|null):Hit[]{
 const hits:Hit[]=[];
 const add=(page:number,raw:string,offset=0)=>{for(const match of findText(raw,query)){
  const start=offset+match.start,end=offset+match.end;
  try{if(word)validateMarks(word,[{section:page,start,end,text:match.text}]);else if(!pdf?.spanBoxes(page,start,end).length)continue;}catch{continue;}
  hits.push({id:`manual:${page}:${start}:${end}`,page,span:{start,end,text:match.text,type:'CONFIDENTIAL',source:'manual',confidence:1},label:`CONFIDENTIAL:${normalizedText(query)}`,accepted:true,reviewed:true});
 }};
 if(pdf)for(let page=0;page<pdf.pageCount();page++)if(state.pageSupport[page]?.analysable)add(page,pdf.pageText(page));
 if(word)word.sections.forEach((s,page)=>s.blocks.forEach(b=>add(page,b.text,b.offset)));
 return hits;
}

import type {Hit} from './state';
import {foldedText,normalizedText} from '../core/text-normalization';
export {normalizedText} from '../core/text-normalization';
export const hitGroupKey=(h:Hit)=>`${h.span.source==='manual'?'manual':'detected'}:${h.span.type}:${normalizedText(h.span.text)}`;
export function hitGroups(hits:readonly Hit[]){
 const map=new Map<string,Hit[]>();
 for(const hit of [...hits].sort((a,b)=>a.page-b.page||a.span.start-b.span.start)){const key=hitGroupKey(hit);const list=map.get(key)??[];list.push(hit);map.set(key,list);}
 return [...map].map(([key,items])=>({key,items,pages:[...new Set(items.map(h=>h.page))],visible:items.filter(h=>!h.accepted).length}));
}
export function findText(raw:string,query:string){
 const folded=foldedText(raw),needle=normalizedText(query),found:{start:number;end:number;text:string}[]=[];
 if(!needle)return found;
 for(let at=folded.text.indexOf(needle);at>=0;at=folded.text.indexOf(needle,at+needle.length)){
  const start=folded.starts[at]!,end=folded.ends[at+needle.length-1]!;
  if(normalizedText(raw.slice(start,end))!==needle)continue;
  if(!found.some(x=>x.start===start&&x.end===end))found.push({start,end,text:raw.slice(start,end)});
 }
 return found;
}

import {FloatingCard,type Anchor} from './FloatingCard';
import {findingsText} from '../i18n/findings';
import {directText} from '../i18n/direct';
import type {Locale} from '../i18n/editor';
import type {Hit} from './state';
export function manualHit(page:number,text:string,start:number,end:number):Hit|null{
 const raw=text.slice(start,end),value=raw.trim();if(!value)return null;start+=raw.indexOf(value);end=start+value.length;
 return {id:`manual:${page}:${start}:${end}`,page,span:{start,end,text:value,type:'CONFIDENTIAL',source:'manual',confidence:1},label:`CONFIDENTIAL:${value}`,accepted:true,reviewed:true};
}
export function wordRange(text:string,start:number,end:number){
 for(const m of text.matchAll(/[\p{L}\p{N}\p{M}_]+(?:[-’'][\p{L}\p{N}\p{M}_]+)*/gu))if(m.index<=start&&m.index+m[0].length>=end)return {start:m.index,end:m.index+m[0].length};
 return {start,end};
}
export function TextSelection({hit,all,anchor,locale,add,close}:{hit:Hit;all:Hit[];anchor:Anchor;locale:Locale;add:(hits:Hit[])=>void;close:()=>void}){
 const t=findingsText[locale];return <FloatingCard anchor={anchor} locale={locale} label={directText[locale].selection} close={close}><p className="selected-text">{hit.span.text}</p><div className="selection-actions"><button onClick={()=>{add([hit]);close();}}>{t.redact}</button>{all.length>1&&<button onClick={()=>{add(all);close();}}>{t.add.replace('{n}',String(all.length))}</button>}</div></FloatingCard>;
}

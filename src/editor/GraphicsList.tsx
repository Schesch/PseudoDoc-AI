import {useEffect,useState,type Dispatch} from 'react';
import type {PixelImage} from '../docx/types';
import {groupGraphics} from '../graphics/group';
import {uxText} from '../i18n/ux';
import {editorText,type Locale} from '../i18n/editor';
import {ImageCanvas} from './GraphicDialog';
import type {Action} from './state';
import type {DecisionItem} from './decisions';
export function GraphicsList({items,locale,dispatch,onLocate,preview,disabled,place,reveal}:{reveal:{id:string;serial:number}|null;place:(page:number)=>string;items:DecisionItem[];locale:Locale;dispatch:Dispatch<Action>;onLocate:(id:string)=>void;preview:(item:DecisionItem)=>PixelImage|null;disabled:boolean}){
 const [open,setOpen]=useState(false),u=uxText[locale],t=editorText[locale],groups=groupGraphics(items);
 useEffect(()=>{if(reveal&&groups.some(group=>group.some(r=>r.id===reveal.id)))setOpen(true);},[reveal?.serial]);
 if(!groups.length)return null;
 return <details className="graphics-list" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{u.graphics} ({groups.length})</summary>{open&&groups.map(group=>{
  const r=group[0]!,pages=[...new Set(group.map(g=>g.page))],pixels=preview(r);
  const allRedacted=group.every(item=>item.active);
  function apply(redact:boolean){
   dispatch({type:'batch',ids:group.map(item=>item.id),redact});
  }
  return <div className={'graphic-row'+(group.some(g=>g.id===reveal?.id)?' selected':'')} data-id={r.id} key={r.id}><button disabled={disabled} className="graphic-preview" onClick={()=>onLocate(r.id)}>{pixels&&<ImageCanvas pixels={pixels} small/>}<span>{u.graphic} · {r.position&&u[r.position]+' · '}{pages.map(place).join(', ')}</span></button>
   <button disabled={disabled} onClick={()=>apply(!allRedacted)}>{allRedacted?t.keep:group.length>1?u.allGraphics:t.redact} · {group.length} {u.scope}</button>
   {group.length>1&&<details><summary>{u.singleGraphic}</summary>{group.map(g=><button key={g.id} disabled={disabled} onClick={()=>onLocate(g.id)}>{place(g.page)}</button>)}</details>}
  </div>;
 })}</details>;
}

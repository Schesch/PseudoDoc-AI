import {useState,type Dispatch} from 'react';
import {FloatingCard,type Anchor} from './FloatingCard';
import {hitGroupKey} from './text-groups';
import {MANUAL_TYPES,type State,type Action,type EntityTypeChoice} from './state';
import {categoryName,type Locale} from '../i18n/editor';
import {findingsText} from '../i18n/findings';
import {directText} from '../i18n/direct';
export function HitPopover({id,anchor,state,dispatch,locale,close}:{id:string;anchor:Anchor;state:State;dispatch:Dispatch<Action>;locale:Locale;close:()=>void}){
 const [scope,setScope]=useState<'one'|'document'>('document');
 const hit=state.hits.find(h=>h.id===id),f=findingsText[locale],d=directText[locale];if(!hit)return null;
 const group=state.hits.filter(h=>hitGroupKey(h)===hitGroupKey(hit)),chosen=scope==='one'?[hit]:group;
 const decide=(accepted:boolean)=>{dispatch({type:'decide',id,scope,accepted});};
 return <FloatingCard anchor={anchor} locale={locale} label={hit.span.text+' · '+categoryName(hit.span.type,locale)+' · '+d.occurrences.replace('{n}',String(group.length))} close={close}>
  <div className="segmented"><button disabled={state.status==='exporting'} aria-pressed={chosen.every(h=>h.accepted)} onClick={()=>decide(true)}>{f.redact}</button><button disabled={state.status==='exporting'} aria-pressed={chosen.every(h=>!h.accepted)} onClick={()=>decide(false)}>{f.visibleChoice}</button></div>
  <label>{d.scope}<select aria-label={d.scope} value={scope} onChange={e=>{setScope(e.target.value as typeof scope);}}><option value="one">{d.one}</option><option value="document">{d.all.replace('{n}',String(group.length))}</option></select></label>
  <label>{f.category}<select aria-label={f.category} value={hit.span.type} disabled={state.status==='exporting'} onChange={e=>dispatch({type:'reclassify',id,scope,category:e.target.value as EntityTypeChoice,label:e.target.value+':'+hit.span.text})}>{MANUAL_TYPES.map(type=><option value={type} key={type}>{categoryName(type,locale)}</option>)}</select></label>
 </FloatingCard>;
}

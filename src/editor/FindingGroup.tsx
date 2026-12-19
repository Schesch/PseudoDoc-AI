import {useEffect,useState,type Dispatch} from 'react';
import {ChevronDown,ChevronRight,Eye,EyeOff} from 'lucide-react';
import {categoryName,type Locale} from '../i18n/editor';
import {findingsText} from '../i18n/findings';
import {decisionText} from '../i18n/decisions';
import {entityCategory,categoryLabels} from './entity-category';
import {MANUAL_TYPES,type Action,type Hit,type EntityTypeChoice} from './state';
import type {DecisionItem} from './decisions';
import type {Reveal} from './Findings';
import type {hitGroups} from './text-groups';
export function FindingGroup({group,onlyVisible,rows,selected,dispatch,locale,disabled,places,place,textAt,onLocate,reveal}:{group:ReturnType<typeof hitGroups>[number];onlyVisible:boolean;rows:DecisionItem[];selected:string|null;dispatch:Dispatch<Action>;locale:Locale;disabled:boolean;places:(pages:number[])=>string;place:(page:number)=>string;textAt:(page:number)=>string;onLocate:(id:string)=>void;reveal:Reveal|null}){
 const [expanded,setExpanded]=useState(false),f=findingsText[locale],d=decisionText[locale];
 const occurrences=onlyVisible?group.items.filter(hit=>!hit.accepted):group.items;
 const first=occurrences[0]!,category=entityCategory(first.span.type);
 const chosen=group.items.some(h=>h.id===selected),allVisible=group.visible===group.items.length,conflicts=group.items.some(h=>rows.find(r=>r.id===h.id)?.conflict);
 useEffect(()=>{if(reveal&&group.items.some(h=>h.id===reveal.id))setExpanded(true);},[reveal?.serial]);
 const change=(accepted:boolean)=>{dispatch({type:'decide',id:first.id,scope:'document',accepted});};
 const scope=f.scope.replace('{n}',String(group.items.length)).replace('{places}',places(group.pages));
 function occurrence(h:Hit){const raw=textAt(h.page),row=rows.find(r=>r.id===h.id);
  return <div className="hit-occurrence" data-id={h.id} key={h.id}>
   <button className="hit-name" disabled={disabled} onClick={()=>onLocate(h.id)}><small>{place(h.page)}</small><span>{raw.slice(Math.max(0,h.span.start-30),h.span.start)}<b>{h.span.text}</b>{raw.slice(h.span.end,h.span.end+30)}</span></button>
   <button className="occurrence-toggle" aria-label={h.accepted?f.oneKeep:f.oneRedact} aria-pressed={!h.accepted} disabled={disabled} onClick={()=>dispatch({type:'decide',id:h.id,scope:'one',accepted:!h.accepted})}>{h.accepted?<EyeOff size={17}/>:<Eye size={17}/>}</button>
   {row?.conflict&&<p className="overlap-note">{d.overlap}</p>}
  </div>;
 }
 return <article className={'hit-card finding-group entity-'+category+(chosen?' selected':'')} data-group={group.key} data-group-pages={JSON.stringify(group.pages)} data-id={first.id}>
  <div className="group-row">
   <button className="group-expand" aria-expanded={expanded} aria-label={f.locations+' '+first.span.text} onClick={()=>setExpanded(!expanded)}>{expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>
   <button className="group-name" disabled={disabled} onClick={()=>{setExpanded(true);onLocate(first.id);}}><strong>{first.span.text}</strong><small><i aria-hidden="true"/>{categoryLabels[category][locale]} · {group.items.length}× · {places(group.pages)}{first.span.source==='manual'?' · '+f.manual:''}</small></button>
   <button className="group-toggle" title={scope} aria-label={(allVisible?f.redact:f.keep)+' · '+first.span.text+' · '+scope} aria-pressed={allVisible} disabled={disabled} onClick={()=>change(allVisible)}>{allVisible?<Eye size={18}/>:<EyeOff size={18}/>}</button>
  </div>
  {conflicts&&<p className="overlap-note">{d.overlap}</p>}
  {group.visible>0&&!allVisible&&<p className="mixed-status">{f.mixed.replace('{n}',String(group.visible)).replace('{total}',String(group.items.length))}</p>}
  {expanded&&<div className="group-occurrences"><label className="reclassify">{f.category}<select aria-label={f.category+' '+first.span.text} disabled={disabled} value={first.span.type} onChange={e=>dispatch({type:'reclassify',id:first.id,scope:'document',category:e.target.value as EntityTypeChoice,label:e.target.value+':'+first.span.text})}>{MANUAL_TYPES.map(type=><option key={type} value={type}>{categoryName(type,locale)}</option>)}</select></label>{occurrences.map(occurrence)}<small className="group-status">{allVisible?d.visible:group.visible?f.mixed.replace('{n}',String(group.visible)).replace('{total}',String(group.items.length)):d.will} · {scope}</small></div>}
 </article>;
}

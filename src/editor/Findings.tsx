import {CustomAreas} from './CustomAreas';
import {GraphicsList} from './GraphicsList';
import {FindingGroup} from './FindingGroup';
import {hitGroups} from './text-groups';
import {uxText} from '../i18n/ux';
import {findingsText} from '../i18n/findings';
import type {PixelImage} from '../docx/types';
import {useLayoutEffect,useRef,useState,type Dispatch} from 'react';
import {Eye,EyeOff} from 'lucide-react';
import {editorText,type Locale} from '../i18n/editor';
import {decisionText} from '../i18n/decisions';
import {entityCategory,categoryLabels} from './entity-category';
import {describeDecision,revealStackedRow,scrollWithin,type DecisionItem} from './decisions';
import type {Action,State,Hit} from './state';
export interface Reveal {id:string;serial:number;stayInDocument?:boolean}
export function Findings({items,state,dispatch,locale,disabled,onSearch,reveal,onLocate,open,preview,counts,textAt,place,children}:{children?:React.ReactNode;items:DecisionItem[];state:State;dispatch:Dispatch<Action>;locale:Locale;disabled:boolean;onSearch:(q:string)=>Hit[];reveal:Reveal|null;onLocate:(id:string)=>void;open:boolean;preview:(r:DecisionItem)=>PixelImage|null;counts:{redacted:number;visible:number};textAt:(p:number)=>string;place:(p:number)=>string}){
 const t=editorText[locale],d=decisionText[locale],f=findingsText[locale],u=uxText[locale];
 const [query,setQuery]=useState(''),[results,setResults]=useState<Hit[]|null>(null),[filter,setFilter]=useState('all');
 const list=useRef<HTMLDivElement>(null),focused=useRef(0);
 const places=(pages:number[])=>state.kind==='pdf'?f.onPages.replace('{pages}',pages.map(p=>p+1).join(', ')):pages.map(place).join(', ');
 const groups=hitGroups(state.hits),visible=groups.filter(g=>filter==='all'||(filter==='exceptions'?g.visible>0:entityCategory(g.items[0]!.span.type)===filter));
 const showOther=filter==='all'||filter==='other';
 const graphicItems=items.filter(r=>r.region&&(showOther||(filter==='exceptions'&&!r.active&&!!state.graphicChoices[r.id])));
 const technical=graphicItems.filter(r=>!r.region!.optional);
 const categoryTypes=[...new Set(visible.flatMap(g=>g.items.map(h=>h.span.type)))];
 useLayoutEffect(()=>{
  if(!open||!reveal||focused.current===reveal.serial)return;
  const show=()=>{const row=list.current?.querySelector<HTMLElement>('[data-id="'+CSS.escape(reveal.id)+'"]');
   if(!row){if(filter!=='all')setFilter('all');return false;}
   for(let el:HTMLElement|null=row.parentElement;el&&el!==list.current;el=el.parentElement)if(el instanceof HTMLDetailsElement)el.open=true;
   focused.current=reveal.serial;scrollWithin(list.current!,row);if(!reveal.stayInDocument)revealStackedRow(row);return true;
  };
  if(show()||!list.current)return;
  // Ein Einzelvorkommen erscheint erst nach dem Aufklappen der Kindkomponente.
  const observer=new MutationObserver(()=>{if(show())observer.disconnect();});observer.observe(list.current,{childList:true,subtree:true});return()=>observer.disconnect();
 },[open,reveal,filter]);
 const technicalRow=(r:DecisionItem)=><div className="hit-occurrence" data-id={r.id} key={r.id}>
  <button className="hit-name" disabled={disabled} onClick={()=>onLocate(r.id)}><small>{place(r.page)}</small>{r.region?.text??u.unreadable}</button>
  <button aria-label={r.active?f.oneKeep:f.oneRedact} disabled={disabled} onClick={()=>dispatch({type:'graphic',id:r.id,choice:{mode:r.active?'keep':'remove',boxes:[]}})}>{r.active?<EyeOff size={17}/>:<Eye size={17}/>}</button>{r.conflict&&<p className="overlap-note">{d.overlap}</p>}
 </div>;
 return <aside className="findings" id="findings-panel" hidden={!open}>
  {children}<div className="findings-title"><h2>{t.hits}</h2></div>
  <p className="findings-count" data-testid="findings-count" data-count={counts.redacted}><span>{u.markCount.replace('{n}',String(counts.redacted))}</span><span>{f.visible.replace('{n}',String(counts.visible))}</span></p>
  <form className="manual-search" onSubmit={event=>{event.preventDefault();if(query.trim())setResults(onSearch(query));}}>
   <input type="search" id="manual-search" aria-label={f.search} placeholder={f.search} disabled={disabled} value={query} onChange={event=>{setQuery(event.target.value);setResults(null);}}/>
  </form>
  {results&&<div className="search-results"><p role="status">{results.length?f.found.replace('{n}',String(results.length)):f.none.replace('{q}',query)}</p>
   {results.length>0&&<button disabled={disabled} onClick={()=>{dispatch({type:'addHits',hits:results});setFilter('all');}}>{f.allRedact}</button>}</div>}
  <div className="finding-filters"><select className="category-filter" value={filter} aria-label={d.filter} disabled={disabled} onChange={e=>setFilter(e.target.value)}>
   <option value="all">{f.all}</option>{Object.entries(categoryLabels).map(([key,label])=><option key={key} value={key}>{label[locale]}</option>)}<option value="exceptions">{f.exceptions}</option>
  </select>
  {filter!=='all'&&filter!=='exceptions'&&categoryTypes.length>0&&<details className="category-actions"><summary>{f.categoryActions}</summary>
   <button disabled={disabled} onClick={()=>dispatch({type:'decideTypes',types:categoryTypes,accepted:true})}>{f.allRedact}</button>
   <button disabled={disabled} onClick={()=>dispatch({type:'decideTypes',types:categoryTypes,accepted:false})}>{f.allKeep}</button>
  </details>}</div>
  <div hidden aria-hidden="true">{items.map(r=><span key={r.id} data-decision={describeDecision(r)}/>)}</div>
  <div className="hit-list" ref={list} data-testid="hit-list">{visible.map(group=><FindingGroup key={group.key} group={group} onlyVisible={filter==='exceptions'} rows={items} selected={state.selectedHitId} dispatch={dispatch} locale={locale} disabled={disabled} places={places} place={place} textAt={textAt} onLocate={onLocate} reveal={reveal}/>)}
   {[false,true].map(sensitive=>{const entries=technical.filter(r=>(r.region?.reason==='sensitive')===sensitive);return entries.length>0&&<details className="technical-list" key={String(sensitive)}><summary>{sensitive?f.imageText:f.unclear} ({entries.length})</summary>{[...new Set(entries.map(r=>r.page))].map(p=><details key={p} data-technical-page={p}><summary>{place(p)} · {entries.filter(r=>r.page===p).length}</summary>{entries.filter(r=>r.page===p).map(technicalRow)}</details>)}</details>;})}
   {showOther&&<CustomAreas state={state} locale={locale} disabled={disabled} dispatch={dispatch} onLocate={onLocate} place={place}/>}
   <GraphicsList reveal={reveal} items={graphicItems} locale={locale} dispatch={dispatch} onLocate={onLocate} preview={preview} disabled={disabled} place={place}/>
   {!visible.length&&!graphicItems.length&&!(showOther&&state.boxes.length)&&<p className="small">{d.empty}</p>}
  </div>
 </aside>;
}

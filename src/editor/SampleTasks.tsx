import {overlaps} from '../graphics/review';
import {useEffect,useState} from 'react';
import {sampleText} from '../i18n/sample';
import type {Locale} from '../i18n/editor';
import type {State} from './state';
import {normalizedText} from './text-groups';
import type {DecisionItem} from './decisions';

interface Props {
 state:State; items:DecisionItem[]; locale:Locale; locate:(id:string)=>void;
 result:()=>void; own:()=>void; download:()=>void; disabled:boolean;
}
export function SampleTasks({state,items,locale,locate,result,own,download,disabled}:Props){
 const t=sampleText[locale],task=state.sample!.task;
 const [hidden,setHidden]=useState(false),[visited,setVisited]=useState(false);
 useEffect(()=>{if(state.view==='result')setVisited(true);},[state.view]);
 const firm=items.filter(row=>row.hit?.span.type==='ORGANIZATION'&&normalizedText(row.hit.span.text)===normalizedText(task.firm));
 const firmDone=firm.length>0&&firm.every(row=>!row.active&&!row.conflict);
 const conflict=items.find(row=>row.active&&firm.some(part=>!part.active&&part.page===row.page&&part.bounds.some(b=>row.boxes.some(a=>overlaps(a,b)))));
 const manualDone=state.hits.some(h=>h.accepted&&h.span.source==='manual')||state.boxes.length>0||items.some(row=>{
  const choice=state.graphicChoices[row.id];
  return row.region?.imageId===row.id&&choice&&(choice.mode==='remove'||choice.mode==='partial'&&choice.boxes.length>0);
 });
 const done=firmDone&&manualDone&&visited;
 const steps=[
  {label:t.firm.replace('{firm}',task.firm),done:firmDone,hint:()=>{const row=conflict??firm[0];if(row)locate(row.id);}},
  {label:t.manual,done:manualDone,hint:()=>document.getElementById('manual-search')?.focus()},
  {label:t.result,done:visited,hint:result}
 ];
 return <section className="sample-tasks" aria-label={t.tasks}>
  <h2><button className="sample-task-toggle" onClick={()=>setHidden(!hidden)} aria-expanded={!hidden}>{t.tasks}<span aria-hidden="true">{hidden?' ▸':' ▾'}</span></button></h2>
  {!hidden&&<><ol>{steps.map((step,i)=><li key={i} data-task={i} data-done={step.done}>
   <span aria-hidden="true">{step.done?'✓':'○'}</span><div>{step.label}
    {i===0&&conflict&&<small className="sample-conflict">{t.overlap}</small>}
    <button data-conflict={i===0?conflict?.id:undefined} disabled={disabled} onClick={step.hint}>{t.hint}</button>
   </div></li>)}</ol>
   {done&&<div className="sample-complete"><h3>{t.done}</h3><button className="button primary" disabled={disabled} onClick={own}>{t.own}</button>
    <button className="button" disabled={disabled} onClick={download}>{t.download}</button></div>}
  </>}
 </section>;
}

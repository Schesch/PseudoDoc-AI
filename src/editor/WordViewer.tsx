import {HitPopover} from './HitPopover';
import {TextSelection,manualHit} from './TextSelection';
import type {Anchor} from './FloatingCard';
import {searchHits} from './text-search';
import {directText} from '../i18n/direct';
import {ViewerToolbar,type ViewerTool} from './ViewerToolbar';
import {REDACTED} from '../docx/write';
import {uxText} from '../i18n/ux';
import {GraphicDialog,ImageCanvas} from './GraphicDialog';
import {effectiveChoice,masks} from '../graphics/review';
import {revealStackedRow,scrollWithin} from './decisions';
import {decisionText} from '../i18n/decisions';
import {businessText} from '../i18n/business';
import {imageRegion,type WordImage} from '../docx/types';
import {useEffect,useMemo,useRef,useState,type Dispatch} from 'react';
import type {Action,State,Hit} from './state';
import type {WordDocument,WordBlock,WordSection} from '../docx/types';
import {validateMarks} from '../docx/write';
import {wordText} from '../i18n/docx';
import {editorText,type Locale} from '../i18n/editor';
import {entityCategory} from './entity-category';
import {areaLabel,readingOrder,repeatedTextSections,sectionSelection} from './word-sections';
export function WordViewer({doc,state,dispatch,locale,disabled,onSearch,onLocate,reveal}:{onSearch:()=>void;reveal:number;onLocate:(id:string)=>void;doc:WordDocument;state:State;dispatch:Dispatch<Action>;locale:Locale;disabled:boolean}){
 const c=directText[locale],t=wordText[locale],e=editorText[locale],page=state.currentPage,original=state.view==='original',result=state.view==='result';
 const [tool,setTool]=useState<ViewerTool>('select'),[error,setError]=useState(false),[range,setRange]=useState<{hit:Hit;anchor:Anchor}|null>(null);
 const [zoom,setZoom]=useState(1);
 const ordered=useMemo(()=>readingOrder(doc.sections),[doc]);
 const sectionHits=useMemo(()=>{
  const byPage=doc.sections.map(()=>[] as Hit[]);
  for(const hit of state.hits)byPage[hit.page]?.push(hit);
  return byPage;
 },[doc,state.hits]);
 const repeated=useMemo(()=>repeatedTextSections(doc.sections),[doc]);
 const displayed=useMemo(()=>ordered.filter(({index})=>{
  const first=repeated.get(index);
  if(first===undefined||index===page)return true;
  const selection=(n:number)=>sectionSelection(doc.sections[n]!,sectionHits[n]!,state.pageSupport[n]?.graphics??[],state.graphicChoices);
  return selection(index)!==selection(first);
 }),[ordered,repeated,sectionHits,page,doc,state.pageSupport,state.graphicChoices]);
 const visibleSections=displayed.map(({section})=>section);
 const [popup,setPopup]=useState<{id:string;anchor:Anchor}|null>(null);
 function closeSelection(){
  window.getSelection()?.removeAllRanges();setRange(null);
 }
 function showHit(id:string,target:HTMLElement){
  closeSelection();setError(false);onLocate(id);setPopup({id,anchor:{rect:target.getBoundingClientRect(),target}});
 }
 function draggingText(){
  const selection=window.getSelection();
  return !!selection&&!selection.isCollapsed&&!!stage.current?.contains(selection.anchorNode);
 }
 const [detail,setDetail]=useState<WordImage|null>(null),g=businessText[locale];
 const detailRegions=detail?state.pageSupport.find(p=>p.graphics?.some(r=>r.id===detail.id))?.graphics:undefined;
 const stage=useRef<HTMLDivElement>(null),shown=useRef(0);
 useEffect(()=>{setRange(null);setPopup(null);setError(false);},[state.view,tool]);
 useEffect(()=>{const el=stage.current?.querySelector<HTMLElement>('.word-mark.selected,.word-picture .selected');if(el&&stage.current){scrollWithin(stage.current,el);if(reveal!==shown.current){revealStackedRow(el);shown.current=reveal;}}},[state.selectedHitId,page,tool,reveal]);
 useEffect(()=>{if(reveal){setPopup(null);setRange(null);setTool('select');const image=doc.sections[page]!.blocks.flatMap(b=>b.runs).find(r=>r.image?.id===state.selectedHitId)?.image;if(image)setDetail(image);}},[reveal]);
 function nativeSelection(){const selection=window.getSelection();if(!selection?.rangeCount||selection.isCollapsed){setRange(null);return;}const selected=selection.getRangeAt(0);const element=(selected.startContainer.nodeType===Node.ELEMENT_NODE?selected.startContainer as HTMLElement:selected.startContainer.parentElement)?.closest<HTMLElement>('[data-word-offset]');if(!element||!stage.current?.contains(element)){setRange(null);return;}const page=Number(element.closest<HTMLElement>('[data-section]')!.dataset.section),section=doc.sections[page]!;if(!element.contains(selected.endContainer)){setRange(null);setError(true);return;}const before=selected.cloneRange();before.selectNodeContents(element);before.setEnd(selected.startContainer,selected.startOffset);const prefix=before.cloneContents();for(const image of Array.from(prefix.querySelectorAll('[data-logical-text]')))image.replaceWith(image.getAttribute('data-logical-text')!);
  if(selected.cloneContents().querySelector('[data-logical-text]')||selected.startContainer.parentElement?.closest('[data-logical-text]')){setRange(null);return;}
  const start=Number(element.dataset.wordOffset)+(prefix.textContent?.length??0);const hit=manualHit(page,section.text,start,start+selected.toString().length);try{if(!hit)return;validateMarks(doc,[{section:page,...hit.span}]);setError(false);setRange({hit,anchor:{rect:selected.getBoundingClientRect(),target:element,fixedRect:true}});}catch{setRange(null);setError(true);}}
 const paragraph=(page:number,index:number)=>{const block:WordBlock=doc.sections[page]!.blocks[index]!,hits=original?[]:sectionHits[page]!.filter(h=>h.span.start<block.offset+block.text.length&&h.span.end>block.offset);const ranges:{start:number;end:number}[]=[];for(const h of hits.filter(h=>h.accepted).sort((a,b)=>a.span.start-b.span.start)){const last=ranges.at(-1);if(last&&h.span.start<=last.end)last.end=Math.max(last.end,h.span.end);else ranges.push({start:h.span.start,end:h.span.end});}let pos=block.offset;
  const nodes=block.runs.flatMap((run,ri)=>{const start=pos;pos+=run.text.length;if(run.field)return [<span key={ri} className="word-field" data-logical-text={run.text}>{run.field==='PAGE'?g.pageField:g.totalField}</span>];if(run.image){
   const im=run.image,parts=state.pageSupport[page]!.graphics!.filter(r=>r.imageId===im.id);
   const rect=(box:import('../pdf/engine').PdfBox)=>({left:box.x0/im.width*100+'%',top:box.y0/im.height*100+'%',width:(box.x1-box.x0)/im.width*100+'%',height:(box.y1-box.y0)/im.height*100+'%'});
   return [<span key={ri} className="word-picture" data-logical-text={run.text} style={{width:Math.max(36,Math.min(620,im.cx/9525))}}>
    <button type="button" data-image={im.id} className={'word-image '+(state.selectedHitId===im.id?'selected':'')} aria-label={g.graphic+' '+im.id.slice(5)} disabled={disabled||original} onClick={()=>{if(result)dispatch({type:'view',view:'marks'});dispatch({type:'select',id:im.id});setDetail(im);}}><ImageCanvas pixels={im} small/></button>
    {!original&&!result&&parts.map(r=>r.id===im.id?null:<button key={r.id} className={'word-ink '+(r.id===state.selectedHitId?'selected':'')} style={rect(r.box)} aria-label={r.text??decisionText[locale].ink} disabled={disabled} onClick={()=>onLocate(r.id)}/>)}
    {!original&&parts.flatMap(r=>masks(r,state.graphicChoices).map((b,i)=><span key={r.id+i} className="image-mask" style={rect(b)}/>))}
</span>];
  }
  const cuts=[...new Set([start,pos,...hits.flatMap(h=>[h.span.start,h.span.end]).filter(n=>n>start&&n<pos)])].sort((a,b)=>a-b);return cuts.slice(0,-1).map((a,i)=>{const b=cuts[i+1]!,cover=hits.filter(h=>a>=h.span.start&&b<=h.span.end),active=cover.some(h=>h.accepted),hit=cover.find(h=>h.id===state.selectedHitId)??cover.find(h=>h.accepted)??cover[0],text=run.text.slice(a-start,b-start),style={fontWeight:run.bold?700:undefined,fontStyle:run.italic?'italic':undefined};if(result&&active){const region=ranges.find(r=>a>=r.start&&a<r.end)!;if(a!==region.start)return null;return <mark key={`${ri}:${i}`} data-result-id={hit!.id} className="word-mark result" role="button" tabIndex={disabled?-1:0} aria-label={uxText[locale].editMark} onClick={()=>{dispatch({type:'view',view:'marks'});onLocate(hit!.id);}} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();dispatch({type:'view',view:'marks'});onLocate(hit!.id);}}}>{REDACTED}</mark>;}return hit&&!result?<mark key={`${ri}:${i}`} data-id={hit.id} role="button" tabIndex={disabled?-1:0} aria-label={`${text}: ${active?e.redact:e.keep}`} className={`word-mark entity-${entityCategory(hit.span.type)} ${active?'redact':'keep'} ${hit.id===state.selectedHitId?'selected':''}`} style={style} onClick={event=>{if(!disabled&&(!event.detail||!draggingText()))showHit(hit.id,event.currentTarget);}} onKeyDown={event=>{if(!disabled&&(event.key==='Enter'||event.key===' ')){event.preventDefault();showHit(hit.id,event.currentTarget);}}}>{text}</mark>:run.reference?<button key={`${ri}:${i}`} className="word-note-reference" disabled={disabled} aria-label={`${t[run.reference.kind]} ${run.reference.id}`} onClick={()=>{const target=doc.sections.findIndex(s=>s.kind===run.reference!.kind&&s.noteId===run.reference!.id);if(target>=0){dispatch({type:'page',page:target});const label=stage.current?.querySelector<HTMLElement>('[data-section="'+target+'"] h2');if(label&&stage.current){scrollWithin(stage.current,label);label.focus({preventScroll:true});}}}}>{text}</button>:<span key={`${ri}:${i}`} style={style}>{text}</span>;});});
  return <p key={block.id} tabIndex={-1} className={block.heading?'word-heading':undefined} data-word-offset={block.offset}>{nodes.length?nodes:<br/>}</p>;
 };
 return <section className="pdf-viewer word-viewer" aria-label={t.structured}>
  <ViewerToolbar onSearch={onSearch} state={state} dispatch={dispatch} locale={locale} disabled={disabled} tool={tool} onTool={setTool} zoom={zoom} setZoom={setZoom}/>
  <div ref={stage} className="document-stage word-stage" onMouseUp={original||result||tool==='rectangle'?undefined:nativeSelection} onTouchEnd={original||result||tool==='rectangle'?undefined:()=>setTimeout(nativeSelection,0)}
   onKeyUp={original||result||tool==='rectangle'?undefined:event=>{
    if(event.key==='Shift'||((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'))nativeSelection();
   }}>
   <article className="word-sheet" style={{zoom}}>
    {displayed.map(({section,index})=><section key={section.id} data-section={index} data-story={section.id} className="word-section">
     {section.kind!=='body'&&<h2 tabIndex={-1}>{section.kind==='footnote'?t.footnotes+' · '+section.noteId:section.kind==='endnote'?t.endnotes+' · '+section.noteId:areaLabel(section,visibleSections,locale)}</h2>}
     {section.flow.map((flow,i)=>flow.kind==='paragraph'?paragraph(index,flow.block):
      <div className="word-table-scroll" key={'table:'+i}><table><tbody>{flow.rows.map((row,j)=><tr key={j}>{row.map((cell,k)=><td key={k} colSpan={Number(flow.cellLayout?.[j]?.[k]?.[0]?.children.find(n=>n.name==='gridSpan')?.attributes.val??1)}>{cell.map(block=>paragraph(index,block))}</td>)}</tr>)}</tbody></table></div>)}
    </section>)}
   </article>
  </div>
  {detail&&detailRegions&&<GraphicDialog immediate region={imageRegion(detail)} pixels={detail} locale={locale} choice={effectiveChoice(detailRegions.find(r=>r.id===detail.id)!,state.graphicChoices)} otherMasks={detailRegions.filter(r=>r.imageId===detail.id&&r.id!==detail.id).flatMap(r=>masks(r,state.graphicChoices))} dispatch={dispatch} close={()=>setDetail(null)}/>}
  {popup&&<HitPopover {...popup} state={state} dispatch={dispatch} locale={locale} close={()=>setPopup(null)}/>}
  {!original&&!result&&tool==='select'&&range&&<TextSelection {...range} all={searchHits(range.hit.span.text,state,null,doc)} locale={locale} add={hits=>dispatch({type:'addHits',hits})} close={closeSelection}/>}
  {error&&<p role="alert" className="error-banner">{c.crossParagraph}</p>}
 </section>;
}

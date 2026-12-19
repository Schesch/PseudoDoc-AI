import type {PdfBox,PdfDocument} from '../pdf/engine';
import type {WordDocument} from '../docx/types';
import {effectiveChoice,imageChoice,masks,overlaps,resolved,type GraphicRegion} from '../graphics/review';
import {sectionImages} from '../docx/types';
import type {Hit,State} from './state';

export interface DecisionItem {
 id:string;page:number;kind:'text'|'region'|'area';boxes:PdfBox[];bounds:PdfBox[];active:boolean;
 hit?:Hit;region?:GraphicRegion;story?:string;block?:number;start?:number;end?:number;conflict?:boolean;
 position?:'topLeft'|'topRight'|'bottom'|'middle';
}
export function decisions(state:State,pdf:PdfDocument|null,word:WordDocument|null):DecisionItem[]{
 const rows:DecisionItem[]=[];
 for(const h of state.hits){
  const boxes=pdf?.spanBoxes(h.page,h.span.start,h.span.end)??[];
  const section=word?.sections[h.page],index=section?.blocks.findIndex(b=>h.span.start>=b.offset&&h.span.end<=b.offset+b.text.length);
  const block=index!==undefined?section?.blocks[index]:undefined;
  rows.push({kind:'text',id:h.id,page:h.page,active:h.accepted,hit:h,bounds:boxes,boxes:h.accepted?boxes:[],block:index,
   story:section?.kind==='body'?'body':section?.id.replace(':',''),start:h.span.start-(block?.offset??0),end:h.span.end-(block?.offset??0)});
 }
 for(const p of state.pageSupport)for(const region of p.graphics??[]){
  const choice=effectiveChoice(region,state.graphicChoices);
  const size=pdf?.pageSize(p.page),centerY=(region.box.y0+region.box.y1)/2;
  const position=size?(centerY<size.height/3?((region.box.x0+region.box.x1)/2<size.width/2?'topLeft':'topRight'):centerY>size.height*2/3?'bottom':'middle'):undefined;
  rows.push({kind:'region',id:region.id,page:p.page,region,position,bounds:[region.box],boxes:resolved(region,choice)?masks(region,state.graphicChoices):[],active:!!choice&&choice.mode!=='keep'});
 }
 state.boxes.forEach(({page,box},i)=>rows.push({kind:'area',id:'area-'+i,page,active:true,bounds:[box],boxes:[box]}));
 for(const r of rows.filter(r=>!r.active)){
  // Ein optionales ganzes Bild dient auch als Werkzeug für eigene Rechtecke. Seine
  // Teilmasken sind einzelne Einträge; nur ausdrücklich beibehaltene Bilder melden Konflikte.
  if(r.region?.optional&&!state.graphicChoices[r.id])continue;
  r.conflict=rows.some(m=>m.page===r.page&&m.active&&m.region?.imageId===r.region?.imageId&&(
   word&&r.hit&&m.hit?r.start!<m.end!&&r.end!>m.start!&&r.block===m.block:r.bounds.some(b=>m.boxes.some(a=>overlaps(a,b)))));
 }
 return rows;
}
// Strukturelle Herkunft der sichtbaren Arbeitsauswahl. Sie bleibt ausschließlich
// im Sitzungs-DOM, damit unabhängige Kontrollen Soll und Datei vergleichen können.
export function describeDecision(r:DecisionItem){
 return JSON.stringify({kind:r.kind,id:r.id,page:r.page,active:r.active,boxes:r.boxes,story:r.story,block:r.block,start:r.start,end:r.end,
  uncertain:!!r.region?.uncertain,reason:r.region?.reason,image:r.region?.imageId,parent:!!r.region?.imageId&&r.id===r.region.imageId,sourceBox:r.region?.box});
}
export function decisionCounts(items:DecisionItem[],state:State,word:WordDocument|null){
 const redacted=word?state.hits.filter(h=>h.accepted).length+word.sections.reduce((sum,s,page)=>sum+sectionImages(s).reduce((n,im)=>{
  const c=imageChoice(state.pageSupport[page]?.graphics??[],im.id,state.graphicChoices);return n+(c.mode==='remove'?1:c.boxes.length);
 },0),0):items.reduce((sum,r)=>sum+r.boxes.length,0);
 return {redacted,visible:items.filter(r=>!r.active&&!r.conflict&&(r.hit||state.graphicChoices[r.id])).length};
}
export function scrollWithin(container:HTMLElement,element:HTMLElement){
 const c=container.getBoundingClientRect(),e=element.getBoundingClientRect();
 if(e.top<c.top)container.scrollTop+=e.top-c.top;else if(e.bottom>c.bottom)container.scrollTop+=e.bottom-c.bottom;
 if(e.left<c.left)container.scrollLeft+=e.left-c.left;else if(e.right>c.right)container.scrollLeft+=e.right-c.right;
}

// Bei gestapelten mobilen Panels liegt die Gegenseite häufig außerhalb des
// Viewports. Auf dem Desktop wird ausschließlich der jeweilige Innenbereich bewegt.
export function revealStackedRow(el:HTMLElement){
 if(!matchMedia('(max-width:900px)').matches)return;
 const r=el.getBoundingClientRect();
 if(r.top<0||r.bottom>innerHeight)el.scrollIntoView({block:'nearest',inline:'nearest'});
}

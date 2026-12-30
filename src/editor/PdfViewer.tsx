import {KeyboardArea} from './KeyboardArea';
import {FloatingCard} from './FloatingCard';
import {TransferDialog} from './TransferDialog';
import {transferText} from '../i18n/transfer';
import {HitPopover} from './HitPopover';
import {TextSelection,manualHit,wordRange} from './TextSelection';
import type {Anchor} from './FloatingCard';
import {searchHits} from './text-search';
import {directText} from '../i18n/direct';
import {ViewerToolbar,type ViewerTool} from './ViewerToolbar';
import {uxText} from '../i18n/ux';
import {effectiveChoice} from '../graphics/review';
import {revealStackedRow,scrollWithin,type DecisionItem} from './decisions';
import {decisionText} from '../i18n/decisions';
import {GraphicDialog} from './GraphicDialog';
import {businessText} from '../i18n/business';
import type {GraphicRegion} from '../graphics/review';
import type {PixelImage} from '../docx/types';
import {useEffect,useMemo,useRef,useState,type Dispatch} from 'react';
import type {PdfDocument,PdfBox} from '../pdf/engine';
import type {State,Action,Hit} from './state';
import {editorText,type Locale} from '../i18n/editor';
import {entityCategory} from './entity-category';
export function PdfViewer({doc,state,items,dispatch,locale,disabled,onSearch,onLocate,reveal}:{onSearch:()=>void;reveal:number;onLocate:(id:string)=>void;doc:PdfDocument;state:State;items:DecisionItem[];dispatch:Dispatch<Action>;locale:Locale;disabled:boolean}) {
 const c=directText[locale],t=editorText[locale],g=businessText[locale]; const canvas=useRef<HTMLCanvasElement>(null);
 const [tool,setTool]=useState<ViewerTool>('select'),[zoom,setZoom]=useState(1),[size,setSize]=useState({width:0,height:0}),[painted,setPainted]=useState(-1);
 const [fitZoom,setFitZoom]=useState<number>();
 const stage=useRef<HTMLDivElement>(null),shown=useRef(0);
 const [drag,setDrag]=useState<PdfBox|null>(null),[renderError,setRenderError]=useState(false);
 const page=state.currentPage,result=state.view==='result';
 const rows=useMemo(()=>items.filter(r=>r.page===page),[items,page]);
 const paper=useRef<HTMLDivElement>(null);
 const [popup,setPopup]=useState<{id:string;anchor:Anchor}|null>(null),[selectionRange,setSelectionRange]=useState<{hit:Hit;anchor:Anchor}|null>(null);
 const pointer=useRef<{start:number;end:number;x:number;y:number;moved:boolean;touch:boolean}|null>(null),hold=useRef<ReturnType<typeof setTimeout>|null>(null),suppressClick=useRef(false);
 useEffect(()=>{setPopup(null);setSelectionRange(null);setDrag(null);pointer.current=null;if(hold.current)clearTimeout(hold.current);},[page,tool,state.view]);
 function showHit(id:string,target:HTMLElement,keyboard=false){if(suppressClick.current){suppressClick.current=false;if(!keyboard)return;}onLocate(id);setSelectionRange(null);setPopup({id,anchor:{rect:target.getBoundingClientRect(),target}});}
 function selectText(start:number,end:number){try{const hit=manualHit(page,doc.pageText(page),start,end);if(!hit)return;const b=doc.spanBoxes(page,hit.span.start,hit.span.end).at(-1)!;const r=paper.current!.getBoundingClientRect();setPopup(null);setSelectionRange({hit,anchor:{rect:new DOMRect(r.left+b.x0*sx,r.top+b.y0*sy,(b.x1-b.x0)*sx,(b.y1-b.y0)*sy),target:paper.current,fixedRect:true}});}catch{setSelectionRange(null);}}
 const [area,setArea]=useState<{index:number;fresh:boolean;anchor:Anchor}|null>(null),[transfer,setTransfer]=useState<number|null>(null),f=transferText[locale];
 useEffect(()=>{setArea(null);setTransfer(null);},[page,state.view]);
 function areaMenu(index:number,target:HTMLElement){dispatch({type:'select',id:'area-'+index});setArea({index,fresh:false,anchor:{rect:target.getBoundingClientRect(),target}});}
 const [detail,setDetail]=useState<{region:GraphicRegion;pixels:PixelImage|null}|null>(null);
 const regions=state.pageSupport[page]?.graphics??[];
 function inspect(region:GraphicRegion){
  try{
   const frame=doc.renderPixels?.(page,2);if(!frame)throw Error('pixels');
   const b=region.box,x=Math.floor(b.x0*2),y=Math.floor(b.y0*2),w=Math.ceil(b.x1*2)-x,h=Math.ceil(b.y1*2)-y;
   const rgba=new Uint8Array(w*h*4);
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){const p=((j+y)*frame.width+x+i)*3,k=(j*w+i)*4;rgba[k]=frame.rgb[p]!;rgba[k+1]=frame.rgb[p+1]!;rgba[k+2]=frame.rgb[p+2]!;rgba[k+3]=255;}
   setDetail({region,pixels:{width:w,height:h,rgba}});
  }catch{setDetail({region,pixels:null});}
 }
 useEffect(()=>{const root=paper.current,selected=root?.querySelector<HTMLElement>('.hit-overlay.selected,.graphic-overlay.selected,.area-overlay.selected');
  if(painted===page&&selected&&root?.parentElement){scrollWithin(root.parentElement,selected);if(reveal!==shown.current){revealStackedRow(selected);shown.current=reveal;}}
 },[painted,page,state.selectedHitId,zoom,tool,reveal]);
 useEffect(()=>{
  let stale=false;setPainted(-1);setRenderError(false);
  void (async()=>{
   const png=doc.renderPagePng(page,zoom*1.25), bitmap=await createImageBitmap(new Blob([png as Uint8Array<ArrayBuffer>],{type:'image/png'}));
   try{
    if(stale||!canvas.current)return;
    canvas.current.width=bitmap.width;canvas.current.height=bitmap.height;
    const ctx=canvas.current.getContext('2d');if(!ctx)throw Error('canvas');
    ctx.drawImage(bitmap,0,0);setSize({width:bitmap.width,height:bitmap.height});setPainted(page);
   }finally{bitmap.close();}
  })().catch(()=>{if(!stale)setRenderError(true);});return ()=>{stale=true;};
 },[doc,page,zoom]);
 useEffect(()=>{if(reveal){setTool('select');const r=regions.find(r=>r.id===state.selectedHitId);if(r)inspect(r);}},[reveal]);
 const dim=doc.pageSize(page),sx=size.width/dim.width||1,sy=size.height/dim.height||1;
 useEffect(()=>{
  const element=stage.current;
  if(!element)return;
  // Ausblenden meldet Breite 0. Bei gleicher Breite den gewählten Zoom behalten.
  let previousWidth=0;
  const observer=new ResizeObserver(()=>{
   const width=element.clientWidth;
   if(!width||width===previousWidth)return;
   previousWidth=width;
   if(innerWidth>900){setFitZoom(undefined);return;}
   const fit=Math.max(.15,Math.min(2,Math.floor((width-26)/(dim.width*1.25)*100)/100));
   setFitZoom(fit);
   setZoom(fit);
  });
  observer.observe(element);
  return ()=>observer.disconnect();
 },[doc,dim.width]);
 const style=(box:PdfBox)=>({left:box.x0*sx,top:box.y0*sy,width:(box.x1-box.x0)*sx,height:(box.y1-box.y0)*sy});
 const point=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:Math.max(0,Math.min(size.width,(e.clientX-r.left)*size.width/r.width))/sx,y:Math.max(0,Math.min(size.height,(e.clientY-r.top)*size.height/r.height))/sy};};
 function addArea(box:PdfBox){const r=paper.current!.getBoundingClientRect();dispatch({type:'addBox',box:{page,box}});setTool('select');setArea({index:state.boxes.length,fresh:true,anchor:{rect:new DOMRect(r.left+box.x0*sx,r.top+box.y1*sy,1,1),target:paper.current,fixedRect:true}});}
 const otherMasks=detail?rows.filter(r=>r.id!==detail.region.id).flatMap(r=>r.boxes).map(b=>({x0:Math.max(b.x0,detail.region.box.x0),y0:Math.max(b.y0,detail.region.box.y0),x1:Math.min(b.x1,detail.region.box.x1),y1:Math.min(b.y1,detail.region.box.y1)})).filter(b=>b.x0<b.x1&&b.y0<b.y1):[];
 return <section className="pdf-viewer" aria-label="PDF">
  <ViewerToolbar onSearch={onSearch} state={state} dispatch={dispatch} locale={locale} disabled={disabled} tool={tool} onTool={setTool} zoom={zoom} fitZoom={fitZoom} setZoom={setZoom}/>
  <div className="document-stage" ref={stage}>
   {renderError?<p role="alert">{t.invalidPdf}</p>:null}
   <div ref={paper} tabIndex={-1} className="paper" style={{width:size.width||744,height:size.height||1053}}><canvas ref={canvas} style={{visibility:painted===page?'visible':'hidden'}} aria-label={`${t.page} ${page+1}`} />
    {state.view!=='original'&&painted===page&&<div className={`pdf-overlay ${tool} ${result?'result':''}`} style={{width:size.width,height:size.height}} onPointerDown={e=>{
      if(disabled||result)return;const p=point(e);
      if(tool==='rectangle'){e.currentTarget.setPointerCapture(e.pointerId);setDrag({x0:p.x,y0:p.y,x1:p.x,y1:p.y});return;}
      if(tool!=='select')return;const at=doc.charIndexAt?.(page,p.x,p.y);if(!at)return;
      pointer.current={...at,x:e.clientX,y:e.clientY,moved:false,touch:e.pointerType==='touch'};suppressClick.current=false;
      if(e.pointerType==='touch')hold.current=setTimeout(()=>{if(pointer.current&&!pointer.current.moved){const w=wordRange(doc.pageText(page),at.start,at.end);selectText(w.start,w.end);suppressClick.current=true;pointer.current=null;}},500);
     }} onPointerMove={e=>{const p=point(e);if(drag){setDrag({...drag,x1:p.x,y1:p.y});return;}const from=pointer.current;if(!from)return;if(Math.hypot(e.clientX-from.x,e.clientY-from.y)>5){from.moved=true;if(hold.current)clearTimeout(hold.current);}if(from.moved&&!from.touch){const at=doc.charIndexAt?.(page,p.x,p.y);if(at){const hit=manualHit(page,doc.pageText(page),Math.min(from.start,at.start),Math.max(from.end,at.end));if(hit)setSelectionRange({hit,anchor:{rect:new DOMRect(e.clientX,e.clientY,1,1),target:null}});}}}}
     onPointerCancel={()=>{setDrag(null);pointer.current=null;if(hold.current)clearTimeout(hold.current);}}
     onPointerUp={e=>{if(hold.current)clearTimeout(hold.current);if(drag){const p=point(e),box={x0:Math.min(drag.x0,p.x),x1:Math.max(drag.x0,p.x),y0:Math.min(drag.y0,p.y),y1:Math.max(drag.y0,p.y)};setDrag(null);if(box.x1-box.x0>3&&box.y1-box.y0>3){addArea(box);}return;}const from=pointer.current;pointer.current=null;if(from?.moved&&!from.touch){suppressClick.current=true;const p=point(e),at=doc.charIndexAt?.(page,p.x,p.y);if(at)selectText(Math.min(from.start,at.start),Math.max(from.end,at.end));}}}
     onDoubleClick={e=>{if(tool!=='select'||result||disabled)return;const r=e.currentTarget.getBoundingClientRect(),at=doc.charIndexAt?.(page,(e.clientX-r.left)/sx,(e.clientY-r.top)/sy);if(at){const w=wordRange(doc.pageText(page),at.start,at.end);selectText(w.start,w.end);}}}>
     {!result&&!disabled&&tool==='rectangle'&&<KeyboardArea key={page} bounds={{x0:0,y0:0,x1:dim.width,y1:dim.height}} locale={locale} minSize={3} onBox={addArea}/>}
     {!result&&tool==='select'&&regions.map((r,i)=><button key={r.id} data-id={r.id} disabled={disabled} className={'graphic-overlay '+(r.uncertain?'uncertain ':'')+(effectiveChoice(r,state.graphicChoices)?.mode??'open')+(state.selectedHitId===r.id?' selected':'')} style={style(r.box)} aria-label={g.graphic+' '+(i+1)} onClick={()=>onLocate(r.id)}></button>)}
     {!result&&rows.flatMap(({hit:h,bounds})=>h?bounds.map((b,i)=><button key={`${h.id}:${i}`} data-id={h.id} type="button" style={style(b)} className={`hit-overlay entity-${entityCategory(h.span.type)} ${h.accepted?'redact':'keep'} ${state.selectedHitId===h.id?'selected':''}`} aria-label={`${h.span.text}: ${h.accepted?t.redact:t.keep}`} onClick={e=>showHit(h.id,e.currentTarget,e.detail===0)} disabled={disabled||tool==='rectangle'}/>):[])}
     {!result&&rows.flatMap(r=>r.kind==='region'?r.boxes.map((b,i)=><span key={r.id+i} className="area-overlay" style={style(b)}/>):[])}
     {!result&&state.boxes.map((b,i)=>b.page!==page?null:<button key={i} disabled={disabled||tool!=='select'} className={'area-overlay manual'+(state.selectedHitId==='area-'+i?' selected':'')} style={style(b.box)} aria-label={decisionText[locale].manual} onClick={e=>areaMenu(i,e.currentTarget)}/>)}
     {result&&rows.flatMap(r=>r.boxes.map((box,i)=><button type="button" key={r.id+':'+i} className="result-mask" data-result-id={r.id} data-result-box={JSON.stringify(box)} style={style(box)} aria-label={uxText[locale].editMark} disabled={disabled} onClick={()=>{dispatch({type:'view',view:'marks'});onLocate(r.id);}}/>))}
     {selectionRange&&!result&&doc.spanBoxes(page,selectionRange.hit.span.start,selectionRange.hit.span.end).map((box,i)=><span key={'selection'+i} className="text-selection-overlay" style={style(box)}/>)}
     {drag&&<div className="drag-overlay" style={style({x0:Math.min(drag.x0,drag.x1),y0:Math.min(drag.y0,drag.y1),x1:Math.max(drag.x0,drag.x1),y1:Math.max(drag.y0,drag.y1)})}/>}
    </div>}
   </div>
  </div>
  {area&&state.boxes[area.index]&&<FloatingCard anchor={area.anchor} locale={locale} label={f.area} hideTitle close={()=>setArea(null)}><div className="selection-actions">{!area.fresh&&<button disabled={disabled} onClick={()=>{dispatch({type:'removeBox',index:area.index});setArea(null);}}>{f.remove}</button>}<button disabled={disabled} onClick={()=>{setTransfer(area.index);setArea(null);}}>{f.transfer}</button></div></FloatingCard>}
  {transfer!==null&&state.boxes[transfer]&&<TransferDialog doc={doc} source={state.boxes[transfer]!} index={transfer} existing={state.boxes} locale={locale} dispatch={dispatch} close={()=>setTransfer(null)}/>}
  {popup&&<HitPopover {...popup} state={state} dispatch={dispatch} locale={locale} close={()=>setPopup(null)}/>}
  {selectionRange&&!pointer.current&&<TextSelection {...selectionRange} all={searchHits(selectionRange.hit.span.text,state,doc,null)} locale={locale} add={hits=>dispatch({type:'addHits',hits})} close={()=>setSelectionRange(null)}/>}
  {detail&&<GraphicDialog {...detail} otherMasks={otherMasks} choice={effectiveChoice(detail.region,state.graphicChoices)} locale={locale} dispatch={dispatch} close={()=>setDetail(null)}/>}
 </section>;
}

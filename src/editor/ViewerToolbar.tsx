import type {Dispatch} from 'react';
import {ChevronLeft,ChevronRight,Minus,Plus,MousePointer2,Search,SquareDashed} from 'lucide-react';
import {businessText} from '../i18n/business';
import {directText} from '../i18n/direct';
import {editorText,type Locale} from '../i18n/editor';
import type {Action,State} from './state';
import {ViewMode} from './ViewMode';

export type ViewerTool='select'|'rectangle';
const standardLevels=[.6,.8,1,1.2,1.5,2];
export function ViewerToolbar({state,dispatch,locale,disabled,tool,onTool,onSearch,zoom,fitZoom,setZoom}:{
 state:State;dispatch:Dispatch<Action>;locale:Locale;disabled:boolean;
 onSearch:()=>void;tool:ViewerTool;onTool:(tool:ViewerTool)=>void;zoom?:number;fitZoom?:number;setZoom?:(value:number)=>void;
}){
 const t=editorText[locale],c=directText[locale],g=businessText[locale],page=state.currentPage;
 const levels=[...new Set([...standardLevels,...(fitZoom?[fitZoom]:[]),...(zoom?[zoom]:[])])].sort((a,b)=>a-b);
 function chooseTool(value:ViewerTool){if(state.view!=='marks')dispatch({type:'view',view:'marks'});onTool(value);}
 return <div className="viewer-toolbar">
  <div className="tool-actions">
   <div className="segmented tools">
    <button aria-label={c.select} aria-description={c.selectionHint} aria-pressed={tool==='select'&&state.view==='marks'} disabled={disabled} onClick={()=>chooseTool('select')}><MousePointer2/><span>{c.select}</span></button>
    <button aria-label={c.rectangle} aria-pressed={tool==='rectangle'&&state.view==='marks'} disabled={disabled} onClick={()=>chooseTool('rectangle')}><SquareDashed/><span>{c.rectangle}</span></button>
   </div>
   <button className="toolbar-search" onClick={onSearch} disabled={disabled}><Search/><span>{t.searchLabel}</span></button>
  </div>
  <div className="toolbar-left">
   {state.kind==='pdf'&&<div className="page-controls">
    <button disabled={disabled||page===0} aria-label={t.previous} onClick={()=>dispatch({type:'page',page:page-1})}><ChevronLeft/></button>
    <label><select aria-label={t.page} disabled={disabled} value={page} onChange={e=>dispatch({type:'page',page:Number(e.target.value)})}>{Array.from({length:state.pageCount},(_,i)=><option key={i} value={i}>{i+1}</option>)}</select><span>{t.of} {state.pageCount}</span></label>
    <button disabled={disabled||page===state.pageCount-1} aria-label={t.next} onClick={()=>dispatch({type:'page',page:page+1})}><ChevronRight/></button>
   </div>}

  </div>
  {zoom!==undefined&&setZoom&&<div className="zoom-controls">
   <button aria-label={g.minus} disabled={disabled||zoom<=levels[0]!} onClick={()=>setZoom(levels.filter(v=>v<zoom).at(-1)??zoom)}><Minus/></button>
   <select aria-label={t.zoom} value={zoom} disabled={disabled} onChange={e=>setZoom(Number(e.target.value))}>{levels.map(v=><option value={v} key={v}>{Math.round(v*100)} %</option>)}</select>
   <button aria-label={g.plus} disabled={disabled||zoom>=levels.at(-1)!} onClick={()=>setZoom(levels.find(v=>v>zoom)??zoom)}><Plus/></button>
  </div>}
  <ViewMode state={state} dispatch={dispatch} locale={locale} disabled={disabled}/>
 </div>;
}

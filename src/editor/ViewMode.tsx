import type {Dispatch} from 'react';
import {Eye,Pencil,FileText} from 'lucide-react';
import type {Action,State} from './state';
import {uxText} from '../i18n/ux';
import type {Locale} from '../i18n/editor';
export function ViewMode({state,dispatch,locale,disabled}:{state:State;dispatch:Dispatch<Action>;locale:Locale;disabled:boolean}){
 const u=uxText[locale],original=locale==='it'?'Originale':'Original';
 return <div className="viewer-mode"><div className="segmented" role="group" aria-label={u.preview}>
  <button disabled={disabled} aria-label={original} aria-pressed={state.view==='original'} onClick={()=>dispatch({type:'view',view:'original'})}><FileText/><span>{original}</span></button>
  <button disabled={disabled} aria-label={u.edit} aria-pressed={state.view==='marks'} onClick={()=>dispatch({type:'view',view:'marks'})}><Pencil/><span>{u.edit}</span></button>
  <button disabled={disabled} aria-label={u.result} aria-pressed={state.view==='result'} onClick={()=>dispatch({type:'view',view:'result'})}><Eye/><span>{u.result}</span></button>
 </div></div>;
}

import type {Dispatch} from 'react';
import type {State,Action} from './state';
import type {Locale} from '../i18n/editor';
import {findingsText} from '../i18n/findings';
import {transferText} from '../i18n/transfer';
export function CustomAreas({state,locale,disabled,dispatch,onLocate,place}:{state:State;locale:Locale;disabled:boolean;dispatch:Dispatch<Action>;onLocate:(id:string)=>void;place:(page:number)=>string}){
 const groups=new Map<string,number[]>();state.boxes.forEach((b,i)=>{const key=b.groupId??String(i);groups.set(key,[...(groups.get(key)??[]),i]);});
 if(!groups.size)return null;const t=transferText[locale];return <details className="custom-areas"><summary>{findingsText[locale].own} ({groups.size})</summary>{[...groups].map(([key,indices])=><details key={key} className="area-group"><summary>{t.area} · {indices.map(i=>place(state.boxes[i]!.page)).join(', ')}</summary>{indices.map(i=><div className="hit-occurrence" key={i} data-id={'area-'+i}><button className="hit-name" disabled={disabled} onClick={()=>onLocate('area-'+i)}>{place(state.boxes[i]!.page)}</button><button disabled={disabled} onClick={()=>dispatch({type:'removeBox',index:i})}>{t.remove}</button></div>)}</details>)}</details>;
}

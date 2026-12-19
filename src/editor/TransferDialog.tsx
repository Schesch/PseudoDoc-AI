import {useCallback,useEffect,useRef,useState,type Dispatch} from 'react';
import type {PdfDocument,BoxRedaction} from '../pdf/engine';
import type {PixelImage} from '../docx/types';
import type {Action} from './state';
import type {Locale} from '../i18n/editor';
import {transferText} from '../i18n/transfer';
import {ImageCanvas} from './GraphicDialog';
import {sameArea,transferProblem,transferBoxes,type TransferProblem} from './area-transfer';
type Choice={page:number;problem:TransferProblem|null;same:boolean;image:PixelImage;width:number;height:number};
function PagePreview({choice,onPaint}:{choice:Choice;onPaint:(page:number,ok:boolean)=>void}){
 const painted=useCallback((ok:boolean)=>onPaint(choice.page,ok),[choice.page,onPaint]);
 return <ImageCanvas pixels={choice.image} onPaint={painted}/>;
}
export function TransferDialog({doc,source,index,existing,locale,dispatch,close}:{existing:readonly BoxRedaction[];doc:PdfDocument;source:BoxRedaction;index:number;locale:Locale;dispatch:Dispatch<Action>;close:()=>void}){
 const modal=useRef<HTMLDialogElement>(null),[choices,setChoices]=useState<Choice[]>([]),[selected,setSelected]=useState<number[]>([]),[painted,setPainted]=useState<number[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(false),t=transferText[locale];
 const onPaint=useCallback((page:number,ok:boolean)=>{if(!ok)setError(true);else setPainted(old=>old.includes(page)?old:[...old,page]);},[]);
 const covered=existing.filter(b=>b===source||(source.groupId&&b.groupId===source.groupId)).map(b=>b.page);
 useEffect(()=>{const d=modal.current!;d.showModal();return()=>d.close();},[]);
 useEffect(()=>{let cancelled=false;setBusy(true);setPainted([]);setError(false);
  void(async()=>{
   if(!doc.renderPixels||doc.pageCount()>100)throw Error('preview');
   const origin=doc.renderPixels(source.page,.5),next:Choice[]=[];
   for(let page=0;page<doc.pageCount();page++){
    if(cancelled)return;const problem=transferProblem(doc,source.page,page,source.box),frame=doc.renderPixels(page,.5),dim=doc.pageSize(page),same=!problem&&sameArea(origin,frame,source.box,.5);
    // Vorschau im RAM auf höchstens 240 Pixel Breite begrenzen.
    const ratio=Math.min(1,240/frame.width),width=Math.max(1,Math.floor(frame.width*ratio)),height=Math.max(1,Math.floor(frame.height*ratio)),rgba=new Uint8Array(width*height*4).fill(255);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const k=(Math.min(frame.height-1,Math.floor(y/ratio))*frame.width+Math.min(frame.width-1,Math.floor(x/ratio)))*3;rgba.set(frame.rgb.subarray(k,k+3),(y*width+x)*4);}
    next.push({page,problem,same,image:{width,height,rgba},...dim});await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   }
   if(cancelled)return;setChoices(next);setSelected(next.filter(c=>!covered.includes(c.page)&&!c.problem&&c.same).map(c=>c.page));setBusy(false);
  })().catch(()=>{if(!cancelled){setError(true);setBusy(false);}});
  return()=>{cancelled=true;};
 },[doc,source,existing]);
 const eligible=choices.filter(c=>!covered.includes(c.page)&&!c.problem);
 function apply(){try{const groupId=source.groupId??crypto.randomUUID(),boxes=transferBoxes(doc,source,selected,groupId);dispatch({type:'addBoxes',source:index,boxes,groupId});close();}catch{setError(true);}}
 return <dialog ref={modal} className="transfer-dialog" aria-label={t.title} onCancel={close}><div className="floating-heading"><h2>{t.title}</h2><button aria-label={t.close} onClick={close}>×</button></div>
 {busy&&<p role="status">{t.loading}</p>}{error&&<p role="alert">{t.failed}</p>}
 {!busy&&!error&&<><div className="transfer-tools"><button className="button primary" onClick={()=>setSelected(eligible.map(c=>c.page))}>{t.all}</button><button onClick={()=>setSelected(eligible.filter(c=>c.same).map(c=>c.page))}>{t.allSame}</button><button onClick={()=>setSelected([])}>{t.none}</button></div><div className="transfer-pages">{choices.map(c=><label key={c.page} className={'transfer-page'+(c.problem?' unavailable':'')} data-transfer-page={c.page}>
 <span><input type="checkbox" disabled={!!c.problem||covered.includes(c.page)} checked={covered.includes(c.page)||selected.includes(c.page)} onChange={e=>setSelected(e.target.checked?[...selected,c.page]:selected.filter(p=>p!==c.page))}/>{t.page} {c.page+1}</span>
 <div className="transfer-preview"><PagePreview choice={c} onPaint={onPaint}/>{!c.problem&&<span className="transfer-mask" style={{left:source.box.x0/c.width*100+'%',top:source.box.y0/c.height*100+'%',width:(source.box.x1-source.box.x0)/c.width*100+'%',height:(source.box.y1-source.box.y0)/c.height*100+'%'}}/>}</div>
 <small>{c.problem?t[c.problem]:covered.includes(c.page)?t.source:c.same?t.same:t.different}</small></label>)}</div></>}
 <div className="transfer-actions"><button className="button primary" disabled={busy||error||painted.length!==choices.length||!selected.length} onClick={apply}>{selected.length===1?t.applyOne:t.apply.replace('{n}',String(selected.length))}</button><button onClick={close}>{t.cancel}</button></div></dialog>;
}

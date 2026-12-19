import {KeyboardArea} from './KeyboardArea';
import {useEffect,useRef,useState,type Dispatch} from 'react';
import type {PixelImage} from '../docx/types';
import type {GraphicRegion,GraphicChoice} from '../graphics/review';
import type {PdfBox} from '../pdf/engine';
import {transferText} from '../i18n/transfer';
import {businessText} from '../i18n/business';
import type {Locale} from '../i18n/editor';
import type {Action} from './state';

const previews=new WeakMap<Uint8Array,ImageData>();
const previewSide=256;
function preview(p:PixelImage){
 const existing=previews.get(p.rgba);if(existing)return existing;
 const scale=Math.min(1,previewSide/Math.max(p.width,p.height)),w=Math.max(1,Math.round(p.width*scale)),h=Math.max(1,Math.round(p.height*scale));
 const data=new ImageData(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=4*(Math.min(p.height-1,Math.floor((y+.5)*p.height/h))*p.width+Math.min(p.width-1,Math.floor((x+.5)*p.width/w)));
  data.data.set(p.rgba.subarray(i,i+4),4*(y*w+x));
 }
 previews.set(p.rgba,data);return data;
}
export function ImageCanvas({pixels,small=false,onPaint}:{pixels:PixelImage;small?:boolean;onPaint?:(ok:boolean)=>void}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const el=ref.current!;
  try{
   const data=small?preview(pixels):new ImageData(new Uint8ClampedArray(pixels.rgba.buffer as ArrayBuffer,pixels.rgba.byteOffset,pixels.rgba.length),pixels.width,pixels.height);
   el.width=data.width;el.height=data.height;const ctx=el.getContext('2d');if(!ctx)throw Error('canvas');
   ctx.putImageData(data,0,0);onPaint?.(true);
  }catch{onPaint?.(false);}
  return ()=>{el.width=el.height=0;};
 },[pixels,small,onPaint]);
 // Beim Einhängen keine große Fläche pro Bildverwendung vorab reservieren.
 return <canvas ref={ref} width={1} height={1} style={{aspectRatio:pixels.width+'/'+pixels.height}}/>;
}
export function GraphicDialog({region,pixels,choice,otherMasks=[],immediate=false,locale,dispatch,close}:{otherMasks?:PdfBox[];immediate?:boolean;region:GraphicRegion;pixels:PixelImage|null;choice?:GraphicChoice;locale:Locale;dispatch:Dispatch<Action>;close:()=>void}){
 const t=businessText[locale],modal=useRef<HTMLDialogElement>(null);
 const [painted,setPainted]=useState<boolean|null>(null);
 const [draftBoxes,setBoxes]=useState<PdfBox[]>(choice?.boxes??[]),[drag,setDrag]=useState<PdfBox|null>(null);
 useEffect(()=>{const dialog=modal.current!;dialog.showModal();return ()=>dialog.close();},[]);
 const boxes=immediate?(choice?.boxes??[]):draftBoxes,copy=transferText[locale];
 const [menu,setMenu]=useState<{index:number;fresh:boolean}|null>(null);
 const surface=useRef<HTMLDivElement>(null),menuClose=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(menu)menuClose.current?.focus({preventScroll:true});},[menu]);
 function dismissMenu(){
  const target=surface.current?.querySelector<HTMLButtonElement>('[data-mask="'+menu?.index+'"]');
  setMenu(null);(target??surface.current)?.focus({preventScroll:true});
 }
 function applyBoxes(next:PdfBox[]){dispatch({type:'graphic',id:region.id,choice:{mode:next.length?'partial':'keep',boxes:next}});}
 function finishBox(box:PdfBox){
  const next=[...boxes,box];
  if(immediate){applyBoxes(next);setMenu({index:boxes.length,fresh:true});}
  else setBoxes(next);
 }
 const g=region.box,dw=g.x1-g.x0,dh=g.y1-g.y0;
 function point(e:React.PointerEvent<HTMLElement>){const b=e.currentTarget.getBoundingClientRect();return {x:g.x0+Math.min(1,Math.max(0,(e.clientX-b.left)/b.width))*dw,y:g.y0+Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))*dh};}
 const normal=(b:PdfBox):PdfBox=>({x0:Math.min(b.x0,b.x1),x1:Math.max(b.x0,b.x1),y0:Math.min(b.y0,b.y1),y1:Math.max(b.y0,b.y1)});
 function boxStyle(b:PdfBox){return {left:(b.x0-g.x0)/dw*100+'%',top:(b.y0-g.y0)/dh*100+'%',width:(b.x1-b.x0)/dw*100+'%',height:(b.y1-b.y0)/dh*100+'%'};}
 function choose(mode:GraphicChoice['mode']){dispatch({type:'graphic',id:region.id,choice:{mode,boxes:mode==='partial'?boxes:[]}});close();}
 return <dialog ref={modal} className="graphic-dialog" onCancel={event=>{if(menu){event.preventDefault();dismissMenu();}else close();}} aria-label={region.uncertain?t.unclear:t.graphic}><h2>{region.uncertain?t.unclear:t.graphics}</h2>
 {pixels?<div ref={surface} tabIndex={-1} className="graphic-surface" style={{aspectRatio:pixels.width+'/'+pixels.height,width:`min(100%, ${Math.max(220,Math.min(880,pixels.width*2))}px, ${Math.max(.1,pixels.width/pixels.height)*50}vh)`}}
 onPointerDown={e=>{if(!painted||boxes.length>=32||immediate&&choice?.mode==='remove')return;setMenu(null);e.currentTarget.setPointerCapture(e.pointerId);const {x,y}=point(e);setDrag({x0:x,y0:y,x1:x,y1:y});}}
 onPointerMove={e=>{if(drag){const p=point(e);setDrag({...drag,x1:p.x,y1:p.y});}}}
 onPointerCancel={()=>setDrag(null)} onPointerUp={e=>{if(!drag)return;const p=point(e),b=normal({...drag,x1:p.x,y1:p.y});if(b.x1>b.x0&&b.y1>b.y0)finishBox(b);setDrag(null);}}>
 <ImageCanvas pixels={pixels} onPaint={setPainted}/>
 {painted&&boxes.length<32&&(!immediate||choice?.mode!=='remove')&&<KeyboardArea bounds={g} locale={locale} onBox={finishBox}/>}
 {[...otherMasks,...(immediate&&choice?.mode==='remove'?[g]:[]),...(immediate?[]:boxes),...(drag?[normal(drag)]:[])].map((b,i)=><span key={i} style={boxStyle(b)}/>)}
 {immediate&&boxes.map((b,i)=><button key={i} type="button" className="image-box" data-mask={i} aria-label={copy.area+' '+(i+1)} style={boxStyle(b)}
  onPointerDown={e=>e.stopPropagation()} onClick={()=>setMenu({index:i,fresh:false})}/>)}</div>:<p role="alert">{t.pixelError}</p>}
 {painted===false&&<p role="alert">{t.pixelError}</p>}
 {menu?<div className="image-area-menu" role="group" aria-label={copy.area}>
 {!menu.fresh&&<button onClick={()=>{applyBoxes(boxes.filter((_,i)=>i!==menu.index));setMenu(null);surface.current?.focus();}}>{copy.remove}</button>}
 <button ref={menuClose} aria-label={copy.close} onClick={dismissMenu}>×</button></div>:<div className="graphic-actions"><button disabled={!painted} onClick={()=>choose('keep')}>{t.keep}</button><button disabled={!painted} onClick={()=>choose('remove')}>{t.remove}</button>{!immediate&&<><button disabled={!painted||!boxes.length} className="button primary" onClick={()=>choose('partial')}>{t.partial}</button><button disabled={!boxes.length} onClick={()=>setBoxes([])}>{t.reset}</button></>}<button onClick={close}>{t.done}</button></div>}</dialog>;
}

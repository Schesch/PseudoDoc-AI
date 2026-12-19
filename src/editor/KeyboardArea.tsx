import {useEffect,useRef,useState} from 'react';
import type {PdfBox} from '../pdf/engine';
import {directText} from '../i18n/direct';
import type {Locale} from '../i18n/editor';

type Point = {x:number; y:number};

// Der Fokuspunkt verwendet dieselben Dokumentkoordinaten wie eine gezogene Fläche.
export function KeyboardArea({bounds,locale,onBox,minSize=0}:{
 bounds:PdfBox; locale:Locale; onBox:(box:PdfBox)=>void; minSize?:number;
}) {
 const width=bounds.x1-bounds.x0,height=bounds.y1-bounds.y0;
 const [point,setPoint]=useState<Point>({x:Math.round(bounds.x0+width/2),y:Math.round(bounds.y0+height/2)});
 const [start,setStart]=useState<Point|null>(null);
 const button=useRef<HTMLButtonElement>(null),t=directText[locale];
 const box=start?{x0:Math.min(start.x,point.x),y0:Math.min(start.y,point.y),x1:Math.max(start.x,point.x),y1:Math.max(start.y,point.y)}:null;
 const left=(x:number)=>100*(x-bounds.x0)/width+'%',top=(y:number)=>100*(y-bounds.y0)/height+'%';
 useEffect(()=>{if(document.activeElement===button.current)button.current?.scrollIntoView({block:'nearest',inline:'nearest'});},[point]);
 function choose(){
  if(!box){setStart(point);return;}
  if(box.x1-box.x0<=minSize||box.y1-box.y0<=minSize)return;
  setStart(null);onBox(box);
 }
 return <>
  <button ref={button} type="button" className="keyboard-area" style={{left:left(point.x),top:top(point.y)}}
   aria-label={t.rectangle+' · '+point.x+', '+point.y} aria-description={t.drawKeys} aria-pressed={!!start}
   onClick={choose} onBlur={()=>setStart(null)} onKeyDown={event=>{
    if(event.key==='Escape'&&start){event.preventDefault();event.stopPropagation();setStart(null);return;}
    const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const delta=directions[event.key];if(!delta)return;
    event.preventDefault();const step=event.shiftKey?10:1;
    setPoint(p=>({x:Math.min(bounds.x1,Math.max(bounds.x0,p.x+step*delta[0])),y:Math.min(bounds.y1,Math.max(bounds.y0,p.y+step*delta[1]))}));
   }}>+</button>
  {box&&<i aria-hidden="true" className="keyboard-area-preview" style={{left:left(box.x0),top:top(box.y0),width:100*(box.x1-box.x0)/width+'%',height:100*(box.y1-box.y0)/height+'%'}}/>}
 </>;
}

import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import type {Locale} from '../i18n/editor';
import {directText} from '../i18n/direct';
export type Anchor={rect:DOMRect;target:HTMLElement|null;fixedRect?:boolean};
/** Dokumentbezogene Karte, mobil am unteren Rand; keine externe Ressource. */
export function FloatingCard({anchor,locale,label,hideTitle=false,close,children}:{anchor:Anchor;locale:Locale;label:string;hideTitle?:boolean;close:()=>void;children:ReactNode}){
 const card=useRef<HTMLDivElement>(null),[position,setPosition]=useState({left:16,top:16});
 const closeRef=useRef(close);closeRef.current=close;
 useLayoutEffect(()=>{
  const el=card.current!;const layout=()=>{const r=!anchor.fixedRect&&anchor.target?.isConnected?anchor.target.getBoundingClientRect():anchor.rect;const height=el.offsetHeight;setPosition({left:Math.max(12,Math.min(innerWidth-el.offsetWidth-12,r.left)),top:Math.max(12,Math.min(innerHeight-height-12,r.bottom+8))});};
  layout();const observer=new ResizeObserver(layout);observer.observe(el);
  const previous=anchor.target??document.activeElement as HTMLElement|null;
  el.querySelector<HTMLElement>('button,select,input')?.focus({preventScroll:true});
  const outside=(e:PointerEvent)=>{if(!el.contains(e.target as Node)&&!anchor.target?.contains(e.target as Node))closeRef.current();};
  const keys=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeRef.current();}if(e.key==='Tab'){const all=Array.from(el.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),input:not(:disabled),[tabindex="0"]'));const at=all.indexOf(document.activeElement as HTMLElement),next=e.shiftKey?(at<=0?all.length-1:at-1):(at+1)%all.length;e.preventDefault();all[next]?.focus();}};
  el.addEventListener('keydown',keys);document.addEventListener('pointerdown',outside);window.addEventListener('resize',layout);window.addEventListener('scroll',layout,true);
  return()=>{observer.disconnect();el.removeEventListener('keydown',keys);document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',layout);window.removeEventListener('scroll',layout,true);if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[anchor]);
 return createPortal(<div ref={card} className={hideTitle?"floating-card area-card":"floating-card"} role="dialog" aria-label={label} style={position}><div className="floating-heading">{!hideTitle&&<strong>{label}</strong>}<button className="floating-close" aria-label={directText[locale].close} onClick={close}>×</button></div>{children}</div>,document.body);
}

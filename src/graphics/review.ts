import type {PdfBox} from '../pdf/engine';

export interface GraphicRegion {
 id:string; box:PdfBox; optional?:boolean; uncertain?:boolean;
 kind?:'unreadable-text'|'graphic'; appearance?:string;
 /** Word-Koordinaten beziehen sich auf genau dieses neue Bildvorkommen. */
 imageId?:string; text?:string; reason?:'layout'|'unclear'|'sensitive'|'image'|'ocr';
}
export type GraphicChoice = {mode:'keep'|'remove'|'partial'; boxes:PdfBox[]};
export type GraphicChoices = Record<string,GraphicChoice>;
// Manueller Eingriff: höchstens 32 Rechtecke. Für das geprüfte Bildvorkommen
// werden getrennte automatische Eingriffe bis zur Analysegrenze vereinigt.
export const IMAGE_MASK_LIMIT=512;
export const keepChoice=():GraphicChoice=>({mode:'keep',boxes:[]});
export const removeChoice=():GraphicChoice=>({mode:'remove',boxes:[]});
export function inside(box:PdfBox, area:PdfBox):boolean {
 return [box.x0,box.y0,box.x1,box.y1].every(Number.isFinite) && box.x0>=area.x0 && box.y0>=area.y0 &&
  box.x1<=area.x1 && box.y1<=area.y1 && box.x0<box.x1 && box.y0<box.y1;
}
export function overlaps(a:PdfBox,b:PdfBox){return a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0;}
export function effectiveChoice(region:GraphicRegion,choices:GraphicChoices):GraphicChoice|undefined{
 return choices[region.id]??(region.uncertain?removeChoice():region.optional?keepChoice():undefined);
}
export function resolved(region:GraphicRegion, choice?:GraphicChoice,limit=32):boolean {
 if(!choice||!inside(region.box,region.box)||!Array.isArray(choice.boxes))return false;
 if(choice.mode==='keep'||choice.mode==='remove')return choice.boxes.length===0;
 return choice.mode==='partial'&&choice.boxes.length>0&&choice.boxes.length<=limit&&choice.boxes.every(b=>inside(b,region.box));
}
export function masks(region:GraphicRegion, choices:GraphicChoices,limit=32):PdfBox[] {
 const choice=effectiveChoice(region,choices);
 if(!resolved(region,choice,limit))throw Error('graphic-decision');
 return choice!.mode==='remove'?[region.box]:choice!.boxes;
}
/** Das Word-Paket enthält eine Pixelmatrix pro Verwendung. Überschneidende Quellen
 * bleiben getrennt änderbar; erst für den Writer werden ihre Masken vereinigt. */
export function imageChoice(regions:readonly GraphicRegion[],id:string,overrides:GraphicChoices):GraphicChoice{
 const image=regions.find(r=>r.id===id&&r.imageId===id);if(!image)throw Error('image-inventory');
 const boxes=regions.filter(r=>r.imageId===id).flatMap(r=>masks(r,overrides));
 if(!boxes.length)return keepChoice();
 if(boxes.some(b=>!inside(b,image.box)))throw Error('image-geometry');
 if(boxes.some(b=>inside(image.box,b)))return removeChoice();
 const unique:PdfBox[]=[];
 for(const box of boxes){
  if(unique.some(b=>inside(box,b)))continue;
  for(let i=unique.length-1;i>=0;i--)if(inside(unique[i]!,box))unique.splice(i,1);
  unique.push(box);
 }
 const choice:GraphicChoice={mode:'partial',boxes:unique};
 if(!resolved(image,choice,IMAGE_MASK_LIMIT))throw Error('image-mask-limit');
 return choice;
}

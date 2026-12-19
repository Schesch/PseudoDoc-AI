import {sectionImages,type WordSection,type WordImage} from '../docx/types';
import {effectiveChoice,type GraphicChoices,type GraphicRegion} from '../graphics/review';
import type {Hit} from './state';
import {wordText} from '../i18n/docx';
import type {Locale} from '../i18n/editor';

export function areaLabel(section:WordSection,sections:WordSection[],locale:Locale){
 const t=wordText[locale];
 if(section.noteId!==undefined)return t[section.kind]+' '+section.noteId;
 if(section.kind!=='header'&&section.kind!=='footer')return t[section.kind];
 if(sections.filter(other=>other.kind===section.kind).length===1)return t[section.kind];
 const variant=section.id.split(':')[1];
 return t[section.kind]+', '+(variant==='first'?t.first:variant==='even'?t.even:t.following);
}
export function readingOrder(sections:WordSection[]){
 function rank(section:WordSection){
  const variant=section.id.split(':')[1];
  const initial=variant==='first'||(variant==='default'&&!sections.some(s=>s.id===section.kind+':first'));
  switch(section.kind){
   case 'header':return initial?0:3;
   case 'body':return 1;
   case 'footer':return initial?2:4;
   case 'footnote':return 5;
   case 'endnote':return 6;
  }
 }
 return sections.map((section,index)=>({section,index})).sort((a,b)=>rank(a.section)-rank(b.section)||(a.section.noteId??0)-(b.section.noteId??0));
}

// Nur die Bildverwendungs-ID ist ortsspezifisch. Position, Format und Pixel
// müssen übereinstimmen, bevor die zweite Darstellung entfallen darf.
function samePixels(left: WordImage[], right: WordImage[]) {
 return left.length === right.length && left.every((image, i) => {
  const pixels = right[i]!.rgba;
  return image.rgba === pixels || (image.rgba.length === pixels.length && image.rgba.every((v,j) => pixels[j] === v));
 });
}

export function repeatedTextSections(sections: WordSection[]) {
 const seen = new Map<string, {index: number; images: WordImage[]}[]>();
 const copies = new Map<number, number>();
 for (const {section,index} of readingOrder(sections)) {
  if (section.kind !== 'header' && section.kind !== 'footer') continue;
  const blocks = section.blocks.map(({id, runs, ...block}) => ({
   ...block, runs: runs.map(({image,...run}) => {
    if (!image) return run;
    const {id,rgba,...placement} = image;
    return {...run,image:placement};
   })
  }));
  const key = JSON.stringify([section.kind,section.flow,blocks]);
  const images = sectionImages(section), candidates = seen.get(key) ?? [];
  const previous = candidates.find(other => samePixels(images,other.images));
  if (previous) copies.set(index,previous.index);
  else { candidates.push({index,images}); seen.set(key,candidates); }
 }
 return copies;
}

// Gleich aussehende Vorlagen können unabhängig voneinander bearbeitet werden.
export function sectionSelection(section: WordSection, hits: Hit[], regions: GraphicRegion[], choices: GraphicChoices) {
 const images = sectionImages(section).map(image => image.id);
 const text = hits.map(h => [h.span.start,h.span.end,h.span.type,h.span.source,h.accepted]);
 const graphics = regions.map(({id,imageId,...region}) => [
  images.indexOf(imageId ?? ''), id === imageId, region, effectiveChoice({id,imageId,...region},choices)
 ]);
 return JSON.stringify([text,graphics]);
}

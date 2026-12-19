export const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
export const CONTENT = 'http://schemas.openxmlformats.org/package/2006/content-types';
export const DOCX_LIMITS = {file:10_000_000,entries:256,part:4_000_000,total:24_000_000,ratio:200,nodes:80_000,depth:48,text:160_000,blocks:2000,sections:100,ms:30_000} as const;
export type DocxCode='docxInvalid'|'docxResources'|'docxImageMemory'|'docxUnsupported'|'docxActive'|'docxEncrypted'|'docxCompression'|'docxGeometry'|'docxField'|'docxMedia'|'docxExternal'|'docxRevision'|'docxRange'|'docxVerify';
export class DocxError extends Error {constructor(readonly code:DocxCode){super(code);}}
export interface PixelImage {width:number;height:number;rgba:Uint8Array}
export interface AxisPosition {relative:string;offset?:number;align?:string}
export interface ImagePlacement {
 cx:number;cy:number;anchor?:{x:AxisPosition;y:AxisPosition;behind:boolean;overlap:boolean;wrap:'none'|'square';side:string;height:number;inCell:boolean};
 distance:[number,number,number,number];
}
export interface WordImage extends PixelImage,ImagePlacement {id:string}
export interface WordRun {text:string;format?:LayoutNode[];image?:WordImage;field?:'PAGE'|'NUMPAGES';pageBreak?:boolean;bold?:boolean;italic?:boolean;reference?:{kind:'footnote'|'endnote';id:number}}
export interface LayoutNode {name:string;attributes:Record<string,string>;children:LayoutNode[]}
export interface WordList {id:number;start:number;template:string;format:string;prefix:string}
export interface WordBlock {numbering?:WordList;layout?:LayoutNode[];id:string;text:string;offset:number;runs:WordRun[];heading:boolean;list:boolean}
export type WordFlow={kind:'paragraph';block:number}|{kind:'table';rows:number[][][];layout?:LayoutNode[];rowSpans?:number[][];cellLayout?:LayoutNode[][][]};
export interface WordSection {id:string;kind:'body'|'header'|'footer'|'footnote'|'endnote';noteId?:number;blocks:WordBlock[];flow:WordFlow[];text:string}
export interface WordDocument {settings?:LayoutNode[];pageLayout?:LayoutNode[];sections:WordSection[];removed:string[]}
export interface WordMark {section:number;start:number;end:number;text:string}
export const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
export function assertDocx(value:unknown,code:DocxCode='docxInvalid'):asserts value {if(!value)throw new DocxError(code);}

export function sectionImages(section:WordSection){return section.blocks.flatMap(b=>b.runs.flatMap(r=>r.image?[r.image]:[]));}
export function imageRegion(image:WordImage){return {id:image.id,box:{x0:0,y0:0,x1:image.width,y1:image.height}};}

// Strukturzeichen dürfen nicht entfernt werden. Liegt ein Treffer darüber, bleiben seine Textteile prüfbar.
export function textSegments(block:WordBlock,from:number,to:number){
 const segments:{start:number;end:number;text:string}[]=[];let pos=0;
 for(const r of block.runs){
  const start=Math.max(from,pos),end=Math.min(to,pos+r.text.length);
  if(start<end&&!r.image&&!r.reference&&!r.field&&!r.pageBreak){
   const last=segments.at(-1);
   if(last?.end===start){last.end=end;last.text=block.text.slice(last.start,end);}
   else segments.push({start,end,text:block.text.slice(start,end)});
  }
  pos+=r.text.length;
 }
 return segments.filter(s=>s.text.trim());
}

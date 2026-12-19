import {unzlibSync,zlibSync} from 'fflate';
import {assertDocx,REL,WORD,type WordImage,type AxisPosition} from '../docx/types';
import {type GraphicChoice} from '../graphics/review';

export interface CheckedNode {listPrefix?:string;name:string;uri:string;attributes:Record<string,string>;children:CheckedNode[];text:string}
const wp='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',a='http://schemas.openxmlformats.org/drawingml/2006/main',pic='http://schemas.openxmlformats.org/drawingml/2006/picture';
export const drawingNamespaces=[wp,a,pic];
function check(ok:unknown):asserts ok{assertDocx(ok,'docxVerify');}
type Match=(n:CheckedNode)=>void;
function element(uri:string,name:string,attributes:Record<string,string>={},children:Match[]=[],text=''):Match{
 return n=>{check(n&&n.uri===uri&&n.name===name&&n.text===text&&children.length===n.children.length);
  check(Object.keys(n.attributes).length===Object.keys(attributes).length);
  for(const [k,v] of Object.entries(attributes))check(n.attributes[k.includes('|')?k:'|'+k]===v);
  children.forEach((cb,i)=>cb(n.children[i]!));
 };
}
const wpNode=(name:string,attrs:Record<string,string>={},children:Match[]=[])=>element(wp,name,attrs,children);
function axis(axis:'H'|'V',pos:AxisPosition){
 return wpNode('position'+axis,{relativeFrom:pos.relative},[element(wp,pos.align?'align':'posOffset',{},[],pos.align??String(pos.offset))]);
}
// Enges Ausgabeprofil – auch alternative/zusätzliche Zeichnungen, Bildattribute und Ziele fallen auf.
export function checkDrawing(node:CheckedNode,im:WordImage){
 const bounds={cx:String(im.cx),cy:String(im.cy)},an=im.anchor,children:Match[]=[];
 const frameAttrs:Record<string,string>={};['T','B','L','R'].forEach((side,k)=>frameAttrs['dist'+side]=String(im.distance[k]));
 if(an){Object.assign(frameAttrs,{simplePos:'0',relativeHeight:String(an.height),behindDoc:String(+an.behind),locked:'0',layoutInCell:String(+an.inCell),allowOverlap:String(+an.overlap)});
  children.push(wpNode('simplePos',{x:'0',y:'0'}),axis('H',an.x),axis('V',an.y));}
 children.push(wpNode('extent',bounds));
 if(an)children.push(an.wrap==='none'?wpNode('wrapNone'):wpNode('wrapSquare',{wrapText:an.side}));
 children.push(wpNode('docPr',{id:im.id.substring(5),name:'Image'}));
 const picture=element(pic,'pic',{},[
  element(pic,'nvPicPr',{},[element(pic,'cNvPr',{id:'0',name:'Image'}),element(pic,'cNvPicPr')]),
  element(pic,'blipFill',{},[element(a,'blip',{[REL+'|embed']:im.id}),element(a,'stretch',{},[element(a,'fillRect')])]),
  element(pic,'spPr',{},[element(a,'xfrm',{},[element(a,'off',{x:'0',y:'0'}),element(a,'ext',bounds)]),element(a,'prstGeom',{prst:'rect'},[element(a,'avLst')])])
 ]);
 children.push(element(a,'graphic',{},[element(a,'graphicData',{uri:pic},[picture])]));
 element(WORD,'drawing',{},[wpNode(an?'anchor':'inline',frameAttrs,children)])(node);
}

export function checkImagePixels(png:Uint8Array,original:WordImage,choice?:GraphicChoice){
 check(choice&&['keep','remove','partial'].includes(choice.mode));
 const boxes=choice.boxes;
 check(choice.mode==='partial'?boxes.length>0&&boxes.length<=512:boxes.length===0);
 for(const b of boxes)check([b.x0,b.y0,b.x1,b.y1].every(Number.isFinite)&&b.x0>=0&&b.y0>=0&&b.x1<=original.width&&b.y1<=original.height&&b.x1>b.x0&&b.y1>b.y0);
 const view=new DataView(png.buffer,png.byteOffset,png.length);
 check([137,80,78,71,13,10,26,10].every((v,i)=>png[i]===v));
 let offset=8,data:Uint8Array|undefined;
 for(const type of ['IHDR','IDAT','IEND']){
  const size=view.getUint32(offset);check(offset+12+size<=png.length&&String.fromCharCode(...png.subarray(offset+4,offset+8))===type);
  const part=png.subarray(offset+8,offset+8+size);
  let crc=0xffffffff;for(const v of png.subarray(offset+4,offset+8+size)){crc^=v;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  check(((~crc)>>>0)===view.getUint32(offset+8+size));
  if(type==='IHDR'){check(size===13&&view.getUint32(offset+8)===original.width&&view.getUint32(offset+12)===original.height&&[8,6,0,0,0].every((v,i)=>part[8+i]===v));}
  if(type==='IDAT')data=part;
  if(type==='IEND')check(size===0);
  offset+=12+size;
 }
 check(offset===png.length&&data);
 const stride=1+4*original.width;
 const raw=unzlibSync(data,{out:new Uint8Array(stride*original.height)});
 check(raw.length===stride*original.height);
 const edges=new Int16Array(original.width+1);
 for(let y=0;y<original.height;y++){
  edges.fill(0);let covering=0;
  for(const b of boxes)if(y<b.y1&&y+1>b.y0){
   const start=Math.floor(b.x0),end=Math.ceil(b.x1);edges[start]=edges[start]!+1;edges[end]=edges[end]!-1;
  }
  check(raw[y*stride]===0);
  for(let x=0;x<original.width;x++){
   const expected=4*(y*original.width+x),at=y*stride+1+x*4;
   if(raw[at+3]===0)check(raw[at]===0&&raw[at+1]===0&&raw[at+2]===0);
   covering+=edges[x]!;const black=choice.mode==='remove'||covering>0;
   for(let c=0;c<4;c++)check(raw[y*stride+1+x*4+c]===(black?(c===3?255:0):(original.rgba[expected+3]===0?0:original.rgba[expected+c])));
  }
 }
 // Schließt auch zusätzliche Daten im komprimierten Strom aus.
 const canonical=zlibSync(raw);check(canonical.length===data.length&&canonical.every((v,i)=>v===data![i]));
}

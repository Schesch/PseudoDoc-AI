import {all,attr,children,is,type XmlElement} from './xml';
import {assertDocx} from './types';

function integer(s:string){assertDocx(/^\d+$/.test(s)&&Number(s)<=2147483647,'docxUnsupported');return Number(s);}
function letters(count:number,upper:boolean){
 assertDocx(count>=1,'docxUnsupported');
 // Word wiederholt nach Z den Buchstaben (AA, BB, …).
 const value=String.fromCharCode((upper?65:97)+(count-1)%26);
 assertDocx(count<=26*20,'docxUnsupported');return value.repeat(Math.ceil(count/26));
}
export function listLabel(layers:readonly XmlElement[],numbering:XmlElement|undefined,counters:Map<string,number>){
 const refs=layers.flatMap(layer=>children(layer).filter(e=>is(e,'numPr')));
 if(!refs.length)return null;
 const property=(name:string)=>refs.flatMap(num=>children(num).filter(e=>is(e,name))).at(-1);
 const idNode=property('numId');assertDocx(idNode,'docxUnsupported');
 const id=integer(attr(idNode,'val'));if(id===0)return null;
 const level=property('ilvl');assertDocx((!level||integer(attr(level,'val'))===0)&&numbering,'docxUnsupported');
 const concrete=all(numbering,'num').filter(n=>attr(n,'numId')===String(id));assertDocx(concrete.length===1,'docxUnsupported');
 const overrides=all(concrete[0]!,'lvlOverride');assertDocx(overrides.length<=1,'docxUnsupported');
 let start:number|undefined;
 if(overrides.length){
  const override=overrides[0]!,values=children(override);
  assertDocx(attr(override,'ilvl')==='0'&&values.length===1&&is(values[0]!,'startOverride'),'docxUnsupported');
  start=integer(attr(values[0]!,'val'));
 }
 const ref=all(concrete[0]!,'abstractNumId');assertDocx(ref.length===1,'docxUnsupported');
 const abstract=all(numbering,'abstractNum').find(n=>attr(n,'abstractNumId')===attr(ref[0]!,'val'));
 const lvl=abstract&&all(abstract,'lvl').find(n=>attr(n,'ilvl')==='0');assertDocx(lvl,'docxUnsupported');
 const fmt=attr(all(lvl,'numFmt')[0]!,'val'),template=attr(all(lvl,'lvlText')[0]!,'val');
 const initial=start??integer(attr(all(lvl,'start')[0]??lvl,'val')||'1');
 if(fmt==='bullet'){
  const symbol:Record<string,string>={'\uf0b7':'•','\uf0a7':'▪','\uf0d8':'➢'};
  const glyph=symbol[template]??template;assertDocx(/^[•◦▪●○‣➢–—-]$/u.test(glyph),'docxUnsupported');
  return {text:glyph+' ',lvl,definition:{id,start:initial,template:glyph,format:fmt,prefix:glyph+' '}};
 }
 assertDocx(['decimal','upperLetter','lowerLetter'].includes(fmt)&&/^%1[.)]$/.test(template),'docxUnsupported');
 const key=String(id),value=counters.has(key)?counters.get(key)!+1:initial;
 counters.set(key,value);
 const text=(fmt==='decimal'?String(value):letters(value,fmt==='upperLetter'))+template.slice(2)+' ';
 return {text,lvl,definition:{id,start:initial,template,format:fmt,prefix:text}};
}

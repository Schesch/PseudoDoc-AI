import {attr,children,is,type XmlElement} from './xml';
import {WORD,assertDocx,type LayoutNode} from './types';

// Nur sichtbare, begrenzte Layoutwerte übernehmen. Keine Original-XML-Fragmente oder Stilnamen.
const colors=/^(?:[0-9a-fA-F]{6}|auto)$/;
const number=(min:number,max:number)=>(v:string)=>/^-?\d+$/.test(v)&&Number(v)>=min&&Number(v)<=max;
const member=(...values:string[])=>(v:string)=>values.includes(v);
type Schema=Record<string,(v:string)=>boolean>;
const size={w:number(0,31680),type:member('auto','dxa','pct','nil')};
const border={val:member('none','nil','single','double','dotted','dashed','thick'),sz:number(0,96),color:(v:string)=>colors.test(v),space:number(0,31)};
const schemas:Record<string,Schema>={
 vMerge:{val:member('restart','continue')},vAlign:{val:member('top','center','bottom','both')},
 type:{val:member('nextPage','nextColumn','continuous','evenPage','oddPage')},
 cols:{num:number(1,45),space:number(0,31680),equalWidth:member('0','1','true','false'),sep:member('0','1','true','false')},
 col:{w:number(1,31680),space:number(0,31680)},
 pgSz:{w:number(1,31680),h:number(1,31680),orient:member('portrait','landscape')},
 pgMar:Object.fromEntries(['top','bottom','left','right','footer','header','gutter'].map(k=>[k,number(0,31680)])),
 gridSpan:{val:number(1,63)},tblPr:{},tblGrid:{},tblW:size,tcW:size,tblLayout:{type:member('fixed','autofit')},gridCol:{w:number(1,31680)},tblBorders:{},tcBorders:{},tcPr:{},
 jc:{val:member('left','right','start','end','center','both','distribute')},shd:{val:member('clear','solid','nil'),fill:v=>colors.test(v),color:v=>colors.test(v)},
 ...Object.fromEntries(['top','bottom','left','right','insideH','insideV','start','end'].map(k=>[k,border]))
};
const descendants:Record<string,string[]>={tblPr:['tblW','jc','tblLayout','tblBorders','shd'],tblGrid:['gridCol'],tblBorders:['top','left','start','bottom','right','end','insideH','insideV'],tcPr:['tcW','gridSpan','tcBorders','shd'],tcBorders:['top','left','start','bottom','right','end','insideH','insideV']};
export function layoutChildren(root:XmlElement,names:readonly string[],desktop=false):LayoutNode[]{
 const result:LayoutNode[]=[];
 for(const el of children(root)){
  if(el.namespaceURI!==WORD||!names.includes(el.localName!))continue;
  const name=el.localName!,rule=schemas[name]!;const attributes:Record<string,string>={};
  for(const [key,validate] of Object.entries(rule)){const value=attr(el,key);if(!value)continue;if(name==='lang'&&!validate(value))continue;
   if(name==='rFonts'&&!validate(value)){attributes[key]='PseudoDoc Sans';continue;}
   assertDocx(validate(value),'docxUnsupported');attributes[key]=value;}
  if(name==='rFonts'&&!Object.keys(attributes).length)continue;
  assertDocx(name==='tab'||name==='gridCol'||name==='col'||!result.some(n=>n.name===name),'docxUnsupported');
  result.push({name,attributes,children:layoutChildren(el,desktop&&name==='tcPr'?[...descendants.tcPr!,'vMerge','vAlign']:desktop&&name==='cols'?['col']:descendants[name]??[],desktop)});
 }
 return result;
}
export function layoutXml(nodes:readonly LayoutNode[]){const xml=(n:LayoutNode):string=>`<w:${n.name}${Object.entries(n.attributes).map(([k,v])=>` w:${k}="${v}"`).join('')}>${n.children.map(xml).join('')}</w:${n.name}>`;return nodes.map(xml).join('');}

const fonts=['PseudoDoc Sans','Arial','Arial Narrow','Calibri','Calibri Light','Aptos','Aptos Display','Cambria','Verdana','Tahoma','Times New Roman','Courier New','Georgia','Helvetica','Liberation Sans','Liberation Serif','Carlito','Symbol'];
const textNodes=['rFonts','color','sz','lang'];
const onOff=member('true','false','0','1','on','off');
Object.assign(schemas,{
 spacing:{before:number(0,31680),after:number(0,31680),line:number(-31680,31680),lineRule:member('auto','exact','atLeast')},
 ind:Object.fromEntries(['left','right','start','end','firstLine','hanging'].map(k=>[k,number(-31680,31680)])),
 tabs:{},tab:{val:member('clear','left','center','right','decimal','bar','num','start','end'),pos:number(-31680,31680),leader:member('none','dot','hyphen','underscore','heavy','middleDot')},
 strike:{val:onOff},vertAlign:{val:member('baseline','superscript','subscript')},
 u:{val:member('single','words','double','thick','dotted','dash','wave','none','dottedHeavy','dashLong','dashDotHeavy','dashDotDotHeavy','dashedHeavy','dashLongHeavy','dotDash','dotDotDash','wavyHeavy','wavyDouble'),color:(v:string)=>colors.test(v)},
 highlight:{val:member('black','blue','cyan','green','magenta','red','yellow','white','darkBlue','darkCyan','darkGreen','darkMagenta','darkRed','darkYellow','darkGray','lightGray','none')},
 pageBreakBefore:{val:onOff},keepNext:{val:onOff},keepLines:{val:onOff},widowControl:{val:onOff},
 lang:{val:member('de-DE','de-AT','de-CH','it-IT','it-CH','en-GB','en-US','en-CA','fr-FR','es-ES')},
 contextualSpacing:{val:onOff},docGrid:{type:member('default','lines','linesAndChars','snapToChars'),linePitch:number(1,31680),charSpace:number(-31680,31680)},
 defaultTabStop:{val:number(1,31680)},autoHyphenation:{val:onOff},hyphenationZone:{val:number(0,31680)},
 pBdr:{},rPr:{},sz:{val:number(1,1638)},color:{val:(v:string)=>colors.test(v)},rFonts:{ascii:member(...fonts),hAnsi:member(...fonts)},
});
Object.assign(descendants,{tabs:['tab'],pBdr:['top','left','bottom','right','between','bar'],rPr:textNodes});
schemas.between=border;schemas.bar=border;
const paragraphNodes=['keepNext','keepLines','pageBreakBefore','widowControl','pBdr','tabs','spacing','ind','contextualSpacing','jc'];
function cascade(layers:LayoutNode[][],order:string[]){
 const values=new Map<string,LayoutNode>();
 for(const layer of layers)for(const node of layer){
  const old=values.get(node.name);
  if(old&&node.name==='tabs'){
   const stops=new Map(old.children.map(tab=>[tab.attributes.pos,tab]));for(const tab of node.children)stops.set(tab.attributes.pos,tab);
   values.set(node.name,{...node,children:[...stops.values()].sort((a,b)=>Number(a.attributes.pos)-Number(b.attributes.pos))});
  }else values.set(node.name,{...node,attributes:{...old?.attributes,...node.attributes}});
 }
 return order.flatMap(k=>values.has(k)?[values.get(k)!]:[]);
}
const sub=(e:XmlElement|undefined,name:string)=>e&&children(e).find(v=>is(v,name));
export function paragraphLayers(p:XmlElement,styles:XmlElement|undefined){
 const props=children(p).find(e=>is(e,'pPr')),id=props&&attr(children(props).find(e=>is(e,'pStyle'))??props,'val');
 const defaults=styles&&children(styles).find(e=>is(e,'docDefaults')),allStyles=styles?children(styles).filter(n=>is(n,'style')):[];
 let style=id?allStyles.find(n=>attr(n,'styleId')===id):allStyles.find(n=>attr(n,'type')==='paragraph'&&attr(n,'default')==='1');
 const chain:XmlElement[]=[],seen=new Set<XmlElement>();
 while(style){assertDocx(!seen.has(style),'docxUnsupported');seen.add(style);chain.unshift(style);const base=children(style).find(e=>is(e,'basedOn'));style=base?allStyles.find(n=>attr(n,'styleId')===attr(base,'val')):undefined;}
 const inherited=[sub(sub(defaults,'pPrDefault'),'pPr'),...chain.map(e=>sub(e,'pPr'))].filter(e=>!!e);
 const runs=[sub(sub(defaults,'rPrDefault'),'rPr'),...chain.map(e=>sub(e,'rPr'))].filter(e=>!!e);
 return {inherited,props,runs};
}
export function paragraphStyle(layers:ReturnType<typeof paragraphLayers>,level?:XmlElement,desktop=false){
 const styleNodes=desktop?[...textNodes,'u','strike','highlight','vertAlign']:textNodes;
 const {inherited,props,runs}=layers,paragraphs=[...inherited,sub(level,'pPr'),props];
 function runStyle(direct?:XmlElement){
  const layers=[...runs,...direct?[direct]:[]].map(el=>layoutChildren(el,styleNodes));
  return cascade(layers,styleNodes);
 }
 const layout=cascade(paragraphs.filter(e=>!!e).map(el=>layoutChildren(el,paragraphNodes)),paragraphNodes);
 const endStyle=runStyle(sub(props,'rPr'));if(endStyle.length)layout.push({name:'rPr',attributes:{},children:endStyle});
 return {layout,runStyle};
}

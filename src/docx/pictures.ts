import {children,is,type XmlElement as E} from './xml';
import {REL,assertDocx,type ImagePlacement,type AxisPosition,type WordImage} from './types';
import type {WordPackage} from './package';
export const WP='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',A='http://schemas.openxmlformats.org/drawingml/2006/main',PIC='http://schemas.openxmlformats.org/drawingml/2006/picture';
const MC='http://schemas.openxmlformats.org/markup-compatibility/2006',VML='urn:schemas-microsoft-com:vml';
const geometry=(condition:unknown):void=>{assertDocx(condition,'docxGeometry');};
const nodes=(el:E,ns:string,tag:string)=>children(el).filter(c=>c.namespaceURI===ns&&c.localName===tag);
function one(el:E,ns:string,tag:string){const values=nodes(el,ns,tag);geometry(values.length===1);return values[0]!;}
function only(el:E,ns:string,tags:string[]){geometry(children(el).every(c=>c.namespaceURI===ns&&tags.includes(c.localName!)));}
const get=(el:E,key:string)=>el.getAttribute(key)??'';
function int(value:string,min:number,max:number){geometry(/^-?\d+$/.test(value));const n=Number(value);geometry(Number.isSafeInteger(n)&&n>=min&&n<=max);return n;}
function position(el:E,horizontal:boolean):AxisPosition{
 const relative=get(el,'relativeFrom');
 geometry((horizontal?['column','page','margin','character','leftMargin','rightMargin','insideMargin','outsideMargin']:['paragraph','line','page','margin','topMargin','bottomMargin','insideMargin','outsideMargin']).includes(relative));
 const pos=children(el);geometry(pos.length===1&&pos[0]!.namespaceURI===WP);const text=pos[0]!.textContent??'';
 if(pos[0]!.localName==='posOffset')return {relative,offset:int(text,-50_000_000,50_000_000)};
 geometry(pos[0]!.localName==='align'&&(horizontal?['left','center','right','inside','outside']:['top','center','bottom','inside','outside']).includes(text));return {relative,align:text};
}
interface Shape {rid:string;crop:number[];layout:ImagePlacement}
const WP14='http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing';
function zeroRelativeSize(e:E){
 if(e.namespaceURI!==WP14||!['sizeRelH','sizeRelV'].includes(e.localName!))return false;
 const value=children(e);return value.length===1&&value[0]!.namespaceURI===WP14&&value[0]!.localName===(e.localName==='sizeRelH'?'pctWidth':'pctHeight')&&value[0]!.textContent==='0';
}
function frameLayout(el:E){
 const frame=children(el)[0];geometry(children(el).length===1&&frame?.namespaceURI===WP&&['anchor','inline'].includes(frame.localName!));const f=frame!;
 geometry(children(f).every(c=>c.namespaceURI===WP&&['extent','effectExtent','docPr','cNvGraphicFramePr','simplePos','positionH','positionV','wrapNone','wrapSquare'].includes(c.localName!)||c.namespaceURI===A&&c.localName==='graphic'||zeroRelativeSize(c)));
 const extent=one(f,WP,'extent'),cx=int(get(extent,'cx'),1,50_000_000),cy=int(get(extent,'cy'),1,50_000_000);
 const layout:ImagePlacement={cx,cy,distance:['distT','distB','distL','distR'].map(k=>int(get(f,k)||'0',0,10_000_000)) as ImagePlacement['distance']};
 geometry(!['1','true'].includes(get(one(f,WP,'docPr'),'hidden')));
 if(f.localName==='anchor'){
  geometry(['','0','false'].includes(get(f,'simplePos')));
  const wp=children(f).filter(c=>['wrapNone','wrapSquare'].includes(c.localName!));geometry(wp.length===1);
  const side=get(wp[0]!,'wrapText')||'bothSides';geometry(['bothSides','left','right','largest'].includes(side));
  layout.anchor={x:position(one(f,WP,'positionH'),true),y:position(one(f,WP,'positionV'),false),behind:['1','true'].includes(get(f,'behindDoc')),overlap:!['0','false'].includes(get(f,'allowOverlap')),inCell:!['0','false'].includes(get(f,'layoutInCell')),height:int(get(f,'relativeHeight')||'0',0,4294967295),side,wrap:wp[0]!.localName==='wrapNone'?'none':'square'};
 }
 return {f,layout,cx,cy};
}
function drawing(el:E):Shape{
 const {f,layout,cx,cy}=frameLayout(el);
 const g=one(one(f,A,'graphic'),A,'graphicData');geometry(get(g,'uri')===PIC&&children(g).length===1);
 const pic=one(g,PIC,'pic');only(pic,PIC,['nvPicPr','blipFill','spPr']);
 const fill=one(pic,PIC,'blipFill');only(fill,A,['blip','srcRect','stretch']);
 const blip=one(fill,A,'blip');geometry(!blip.hasAttributeNS(REL,'link')&&children(blip).every(c=>c.namespaceURI===A&&c.localName==='extLst'&&
  Array.from(c.getElementsByTagName('*')).every(n=>n.localName==='ext'||n.localName==='useLocalDpi')));
 const stretch=one(fill,A,'stretch'),fillRect=one(stretch,A,'fillRect');geometry(fillRect.attributes.length===0);
 const sp=one(pic,PIC,'spPr');only(sp,A,['xfrm','prstGeom','ln','noFill']);
 for(const line of nodes(sp,A,'ln'))geometry(children(line).length===1&&children(line)[0]!.localName==='noFill');
 const geo=one(sp,A,'prstGeom');geometry(get(geo,'prst')==='rect');
 const xfrm=one(sp,A,'xfrm');geometry(['rot','flipH','flipV'].every(a=>['','0','false'].includes(get(xfrm,a))));
 const off=one(xfrm,A,'off'),ext=one(xfrm,A,'ext');geometry(get(off,'x')==='0'&&get(off,'y')==='0'&&int(get(ext,'cx'),1,50_000_000)===cx&&int(get(ext,'cy'),1,50_000_000)===cy);
 const crop=nodes(fill,A,'srcRect');geometry(crop.length<=1);
 return {rid:blip.getAttributeNS(REL,'embed')??'',layout,crop:['l','t','r','b'].map(k=>int(crop.length?get(crop[0]!,k)||'0':'0',0,99999)/100000)};
}
const office='urn:schemas-microsoft-com:office:office';
function onlyAttributes(el:E,allowed:string[]){
 for(let i=0;i<el.attributes.length;i++){const v=el.attributes.item(i)!;
  geometry(v.namespaceURI==='http://www.w3.org/2000/xmlns/'||allowed.includes((v.namespaceURI??'')+'|'+v.localName));
 }
}
function standardVmlTemplate(t:E){
 onlyAttributes(t,['|id','|coordsize','|filled','|stroked','|path',office+'|spt']);
 geometry(get(t,'id')==='_x0000_t75'&&get(t,'coordsize')==='21600,21600'&&t.getAttributeNS(office,'spt')==='75'&&
  get(t,'path')==='m@4@5l@4@11@9@11@9@5xe'&&get(t,'filled')==='f'&&get(t,'stroked')==='f');
 const fs=one(t,VML,'formulas');
 const equations=['if lineDrawn pixelLineWidth 0','sum @0 1 0','sum 0 0 @1','prod @2 1 2','prod @3 21600 pixelWidth','prod @3 21600 pixelHeight','sum @0 0 1','prod @6 1 2','prod @7 21600 pixelWidth','sum @8 21600 0','prod @7 21600 pixelHeight','sum @10 21600 0'];
 geometry(children(fs).length===equations.length&&children(fs).every((f,i)=>f.namespaceURI===VML&&f.localName==='f'&&get(f,'eqn')===equations[i]));
 geometry(children(t).every(n=>n===fs||n.namespaceURI===VML&&['stroke','path'].includes(n.localName!)||n.namespaceURI===office&&n.localName==='lock'));
 for(const n of nodes(t,VML,'path'))onlyAttributes(n,[office+'|extrusionok','|gradientshapeok',office+'|connecttype']);
}
function legacy(el:E):Shape{
 const shape=one(el,VML,'shape'),img=one(shape,VML,'imagedata');
 geometry(children(el).every(e=>e.namespaceURI===VML&&['shape','shapetype'].includes(e.localName!))&&children(shape).every(e=>e===img));
 onlyAttributes(shape,['|id','|type','|style','|stroked',office+'|spid',office+'|allowincell']);
 onlyAttributes(img,[REL+'|id',office+'|title','|cropleft','|cropright','|croptop','|cropbottom']);
 geometry(get(shape,'type')==='#_x0000_t75'&&nodes(el,VML,'shapetype').length<=1);
 for(const t of nodes(el,VML,'shapetype'))standardVmlTemplate(t);
 const styles=new Map((get(shape,'style')).split(';').filter(Boolean).map(s=>s.split(':').map(v=>v.trim()) as [string,string]));
 geometry([...styles.keys()].every(k=>['width','height','visibility','mso-wrap-style','position','margin-left','margin-top','mso-position-horizontal-relative','mso-position-vertical-relative','mso-position-horizontal','mso-position-vertical','z-index'].includes(k))&&styles.get('visibility')!=='hidden'&&['','false','f','0'].includes(get(shape,'stroked'))&&!get(img,'src'));
 const unit=(value:string,min:number)=>{if(value==='0'&&min<=0)return 0;const m=/^(-?\d+(?:\.\d+)?)(pt|px|in|cm|mm)$/.exec(value);geometry(m);const units:Record<string,number>={pt:12700,px:9525,in:914400,cm:360000,mm:36000};return int(String(Math.round(Number(m![1])*units[m![2]!]!)),min,50_000_000);};
 const layout:ImagePlacement={cx:unit(styles.get('width')??'',1),cy:unit(styles.get('height')??'',1),distance:[0,0,0,0]};
 if(styles.has('position')){
  geometry(styles.get('position')==='absolute');
  const axis=(dir:'horizontal'|'vertical'):AxisPosition=>{
   const ref=styles.get('mso-position-'+dir+'-relative')??'text';
   const rel:Record<string,string>={text:dir==='horizontal'?'column':'paragraph',page:'page',margin:'margin',char:'character',line:'line'};
   geometry(ref in rel);const align=styles.get('mso-position-'+dir);
   if(align&&align!=='absolute'){geometry((dir==='horizontal'?['left','center','right']:['top','center','bottom']).includes(align));return {relative:rel[ref]!,align};}
   return {relative:rel[ref]!,offset:unit(styles.get(dir==='horizontal'?'margin-left':'margin-top')??'0',-50_000_000)};
  };
  const z=int(styles.get('z-index')??'0',-2147483648,2147483647);
  layout.anchor={x:axis('horizontal'),y:axis('vertical'),height:Math.abs(z),behind:z<0,overlap:true,inCell:true,wrap:'none',side:'bothSides'};
 }else geometry(!['margin-left','margin-top','mso-position-horizontal','mso-position-vertical','z-index'].some(k=>styles.has(k)));
 const crop=['cropleft','croptop','cropright','cropbottom'].map(k=>{const v=get(img,k)||'0';geometry(/^\d+(\.\d+)?f?$/.test(v));const value=v.endsWith('f')?Number(v.slice(0,-1))/65536:Number(v);geometry(value>=0&&value<1);return value;});
 return {rid:img.getAttributeNS(REL,'id')??'',crop,layout};
}
const WPS='http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
function solidRectangle(choice:E,fallback:E,pkg:WordPackage):WordImage{
 const {f,cx,cy,layout}=frameLayout(one(choice,'http://schemas.openxmlformats.org/wordprocessingml/2006/main','drawing'));
 const data=one(one(f,A,'graphic'),A,'graphicData');geometry(get(data,'uri')===WPS&&children(data).length===1);
 const wsp=one(data,WPS,'wsp');only(wsp,WPS,['cNvSpPr','spPr','style','bodyPr']);
 const sp=one(wsp,WPS,'spPr');only(sp,A,['xfrm','prstGeom','solidFill','ln']);const xfrm=one(sp,A,'xfrm');
 geometry(['rot','flipH','flipV'].every(a=>['','0','false'].includes(get(xfrm,a))));
 const off=one(xfrm,A,'off'),ext=one(xfrm,A,'ext'),color=one(one(sp,A,'solidFill'),A,'srgbClr'),rgb=get(color,'val');
 geometry(get(off,'x')==='0'&&get(off,'y')==='0'&&Number(get(ext,'cx'))===cx&&Number(get(ext,'cy'))===cy&&get(one(sp,A,'prstGeom'),'prst')==='rect'&&
  /^[0-9a-f]{6}$/i.test(rgb)&&!children(color).length&&children(one(sp,A,'ln')).length===1&&one(one(sp,A,'ln'),A,'noFill'));
 const geometryNode=one(sp,A,'prstGeom'),fill=one(sp,A,'solidFill');
 geometry(children(fill).length===1&&children(geometryNode).every(e=>e.namespaceURI===A&&e.localName==='avLst'&&!children(e).length));
 const style=nodes(wsp,WPS,'style')[0];
 if(style){only(style,A,['lnRef','fillRef','effectRef','fontRef']);geometry(get(one(style,A,'effectRef'),'idx')==='0');}
 const body=nodes(wsp,WPS,'bodyPr')[0];
 if(body)geometry(children(body).every(e=>e.namespaceURI===A&&(e.localName==='noAutofit'||e.localName==='prstTxWarp'&&get(e,'prst')==='textNoShape')));
 const rect=one(one(fallback,'http://schemas.openxmlformats.org/wordprocessingml/2006/main','pict'),VML,'rect');
 geometry(children(one(fallback,'http://schemas.openxmlformats.org/wordprocessingml/2006/main','pict')).length===1&&
  children(rect).every(e=>e.namespaceURI==='urn:schemas-microsoft-com:office:word'&&e.localName==='wrap'&&!children(e).length)&&
  get(rect,'fillcolor').toLowerCase()==='#'+rgb.toLowerCase()&&['f','false','0'].includes(get(rect,'stroked')));
 onlyAttributes(rect,['|id','|style','|fillcolor','|stroked','|strokeweight','http://schemas.microsoft.com/office/word/2010/wordml|anchorId',office+'|spid',office+'|gfxdata']);
 const css=new Map(get(rect,'style').split(';').filter(Boolean).map(s=>s.split(':').map(x=>x.trim()) as [string,string]));
 const ordinary=['position','margin-left','margin-top','width','height','z-index','visibility','mso-wrap-style','mso-width-percent','mso-height-percent','mso-wrap-distance-left','mso-wrap-distance-right','mso-wrap-distance-top','mso-wrap-distance-bottom','mso-position-horizontal','mso-position-horizontal-relative','mso-position-vertical','mso-position-vertical-relative','mso-width-relative','mso-height-relative','v-text-anchor'];
 geometry([...css.keys()].every(k=>ordinary.includes(k))&&css.get('position')==='absolute'&&(!css.has('visibility')||css.get('visibility')==='visible'));
 for(const k of ['mso-width-percent','mso-height-percent'])geometry(!css.has(k)||css.get(k)==='0');
 const anchor=layout.anchor;geometry(anchor&&anchor.wrap==='none');
 for(const dir of ['horizontal','vertical'])geometry(!css.has('mso-position-'+dir)||css.get('mso-position-'+dir)==='absolute');
 const wrap=children(rect);
 geometry(wrap.length<=1);
 if(wrap[0]){
  onlyAttributes(wrap[0],['|type','|anchorx','|anchory']);
  geometry(['','none'].includes(get(wrap[0],'type')));
  const x=get(wrap[0],'anchorx'),y=get(wrap[0],'anchory');
  geometry((!x||(x==='text'?'column':x)===anchor!.x.relative)&&(!y||(y==='text'?'paragraph':y)===anchor!.y.relative));
 }
 const points=(key:string,emu:number)=>{const v=css.get(key);geometry(v&&/^-?\d+(?:\.\d+)?pt$/.test(v)&&Math.abs(parseFloat(v!)*12700-emu)<=700);};
 points('width',cx);points('height',cy);points('margin-left',anchor!.x.offset??NaN);points('margin-top',anchor!.y.offset??NaN);
 geometry(css.get('mso-position-horizontal-relative')===anchor!.x.relative&&
  css.get('mso-position-vertical-relative')===(anchor!.y.relative==='paragraph'?'text':anchor!.y.relative)&&Number(css.get('z-index'))===anchor!.height&&!anchor!.behind);
 assertDocx(++pkg.occurrences<=80,'docxResources');
 return {id:'image'+pkg.occurrences,width:1,height:1,rgba:Uint8Array.of(parseInt(rgb.slice(0,2),16),parseInt(rgb.slice(2,4),16),parseInt(rgb.slice(4),16),255),...layout};
}
export const isPicture=(el:E)=>is(el,'drawing')||is(el,'pict')||el.namespaceURI===MC&&el.localName==='AlternateContent';
export function picture(el:E,pkg:WordPackage,part:string):WordImage{
 let shape:Shape;
 if(el.namespaceURI===MC){
  const choice=one(el,MC,'Choice'),fallback=one(el,MC,'Fallback');
  geometry(children(el).length===2&&children(choice).length===1&&is(children(choice)[0]!,'drawing')&&children(fallback).length===1&&is(children(fallback)[0]!,'pict'));
  const requires=get(choice,'Requires').trim().split(/\s+/);
  if(requires.length===1&&choice.lookupNamespaceURI(requires[0]!)===WPS)return solidRectangle(choice,fallback,pkg);
  geometry(requires.every(prefix=>[WP,A,PIC].includes(choice.lookupNamespaceURI(prefix)??'')));
  shape=drawing(children(choice)[0]!);
  const alternate=legacy(children(fallback)[0]!);
  const images=pkg.relations.get(part)?.filter(r=>r.type==='image'&&!r.external)??[];
  const modern=images.find(r=>r.id===shape.rid),older=images.find(r=>r.id===alternate.rid);
  geometry(modern&&older&&modern.target===older.target&&shape.crop.every((v,i)=>Math.abs(v-alternate.crop[i]!)<1e-9)&&
   shape.layout.cx===alternate.layout.cx&&shape.layout.cy===alternate.layout.cy&&JSON.stringify(shape.layout.anchor)===JSON.stringify(alternate.layout.anchor)&&shape.layout.distance.every((v,i)=>v===alternate.layout.distance[i]));
 }else shape=is(el,'drawing')?drawing(el):legacy(el);
 const rel=pkg.relations.get(part)?.find(r=>r.id===shape.rid&&r.type==='image'&&!r.external);
 const src=rel&&pkg.media.get(rel.target);assertDocx(src,'docxMedia');
 const [l,t,r,b]=shape.crop as [number,number,number,number];
 const x=Math.ceil(l*src.width),y=Math.ceil(t*src.height),cw=Math.floor((1-r)*src.width)-x,ch=Math.floor((1-b)*src.height)-y;
 geometry(cw>0&&ch>0);
 assertDocx(++pkg.occurrences<=80,'docxResources');
 const width=Math.min(cw,Math.max(1,Math.ceil(shape.layout.cx*180/914400))),height=Math.min(ch,Math.max(1,Math.ceil(shape.layout.cy*180/914400)));
 const image={id:'image'+pkg.occurrences,width,height,rgba:new Uint8Array(),...shape.layout};
 pkg.jobs.push({source:rel!.target,crop:{x,y,width:cw,height:ch},image});
 return image;
}

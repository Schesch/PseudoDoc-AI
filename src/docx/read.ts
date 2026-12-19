import {mergedRows,checkSections,pageLayout} from './desktop-layout';
import {listLabel} from './lists';
import {layoutChildren,paragraphLayers,paragraphStyle} from './layout';
import {readWordZip} from './zip';
import {isPicture,picture} from './pictures';
import {controlContent,fieldCode,fieldMarker} from './fields';
import {imageWorkspace,reserve} from './png-rows';
import {decodeMedia,dimensions} from './media';
import {inspectPackage,mediaPath,type WordPackage} from './package';
import {children,is,attr,all,type XmlElement} from './xml';
import {WORD,REL,DOCX_LIMITS as L,assertDocx,DocxError,pause,type WordDocument,type WordSection,type WordBlock,type WordRun,type WordFlow} from './types';
const ignored=new Set(['bookmarkStart','bookmarkEnd','commentRangeStart','commentRangeEnd','proofErr','permStart','permEnd']);
const properties=new Set(['pPr','rPr','tblPr','tblGrid','trPr','tcPr']);
const numeric=(value:string)=>{assertDocx(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)<=2147483647);return Number(value);};
function readParagraph(p:XmlElement,pkg:WordPackage,part:string,counters:Map<string,number>):Omit<WordBlock,'id'|'offset'> {
 const layers=paragraphLayers(p,pkg.xml.get('word/styles.xml'));
 const label=listLabel(layers.props?[...layers.inherited,layers.props]:layers.inherited,pkg.xml.get('word/numbering.xml'),counters);
 const runs:WordRun[]=[],prefix=label?.text,style=paragraphStyle(layers,label?.lvl,pkg.desktop);
 if(pkg.desktop&&layers.props){
  const section=children(layers.props).find(n=>is(n,'sectPr'));
  if(section){assertDocx(part===pkg.main,'docxUnsupported');style.layout.push({name:'sectPr',attributes:{},children:pageLayout(section)});}
 }
 if(prefix)runs.push({text:prefix,format:style.runStyle()});
 const fieldArea=/^word\/(header|footer)\d+\.xml$/.test(part);
 let field:{code:string;result:boolean}|null=null;
 function emitField(code:string){const name=fieldCode(code);runs.push({text:'{'+name+'}',field:name});}
 function inline(e:XmlElement,marks:Pick<WordRun,'bold'|'italic'|'format'>={}) {
  if(isPicture(e)){assertDocx(!field,'docxField');runs.push({text:'\uFFFC',image:picture(e,pkg,part)});return;}
  assertDocx(e.namespaceURI===WORD,'docxUnsupported');const name=e.localName!;
  if(ignored.has(name)||properties.has(name)||name==='commentReference'||name==='lastRenderedPageBreak'){
   assertDocx(!['t','drawing','pict','sdt','fldChar','fldSimple','instrText'].some(tag=>all(e,tag).length),'docxUnsupported');return;
  }
  if(name==='r'){const props=children(e).find(c=>is(c,'rPr'));const flag=(n:string)=>{const f=props&&all(props,n)[0];return !!f&&!['0','false','off'].includes(attr(f,'val'));};for(const c of children(e))inline(c,{bold:flag('b'),italic:flag('i'),format:style.runStyle(props)});return;}
  if(name==='sdt'){assertDocx((fieldArea||pkg.desktop)&&!field,'docxField');for(const child of controlContent(e,pkg.desktop))inline(child,marks);return;}
  if(name==='fldSimple'){
   assertDocx(fieldArea&&!field&&children(e).every(r=>is(r,'r')&&children(r).every(t=>is(t,'rPr')||is(t,'t')&&/^\s*\d*\s*$/.test(t.textContent??''))),'docxField');
   emitField(attr(e,'instr'));return;
  }
  if(name==='fldChar'){
   assertDocx(fieldArea,'docxField');const marker=fieldMarker(e);
   if(marker==='begin'){assertDocx(!field,'docxField');field={code:'',result:false};}
   else if(marker==='separate'){assertDocx(field&&!field.result,'docxField');fieldCode(field.code);field.result=true;}
   else{assertDocx(field,'docxField');emitField(field.code);field=null;}
   return;
  }
  if(name==='instrText'){assertDocx(field&&!field.result&&!children(e).length,'docxField');field.code+=e.textContent??'';return;}
  if(field){assertDocx(field.result&&name==='t'&&/^\s*\d*\s*$/.test(e.textContent??''),'docxField');return;}
  if(name==='br'&&attr(e,'type')==='page'){runs.push({text:'\f',pageBreak:true});return;}
  if(name==='t'){assertDocx(!children(e).length);runs.push({text:e.textContent??'',...marks});return;}
  if(name==='tab'||name==='br'||name==='cr'){assertDocx(name!=='br'||!attr(e,'type')||attr(e,'type')==='textWrapping','docxUnsupported');runs.push({text:name==='tab'?'\t':'\n',...marks});return;}
  if(name==='noBreakHyphen'||name==='softHyphen'){runs.push({text:name==='noBreakHyphen'?'‑':'\u00ad',...marks});return;}
  if(name==='footnoteReference'||name==='endnoteReference'){const id=numeric(attr(e,'id')),kind=name==='footnoteReference'?'footnote':'endnote';runs.push({text:`[${kind==='footnote'?'F':'E'}${id}]`,reference:{id,kind}});return;}
  if(name==='footnoteRef'||name==='endnoteRef')return;
  if(name==='hyperlink'){for(const c of children(e))inline(c,marks);return;}
  throw new DocxError('docxUnsupported');
 }
 for(const e of children(p))inline(e);
 assertDocx(!field,'docxField');
 const text=runs.map(r=>r.text).join('');assertDocx(!/[\x00-\x08\x0b\x0e-\x1f]/.test(text));
 return {text,runs,numbering:label?.definition,layout:style.layout,heading:!!all(p,'pStyle').some(e=>/^Heading[1-6]$/i.test(attr(e,'val'))),list:!!prefix};
}
function readArea(root:XmlElement,pkg:WordPackage,kind:WordSection['kind'],id:string,part:string,noteId?:number):WordSection {
 const scan=[root];while(scan.length){const e=scan.pop()!;
  if(e.namespaceURI===WORD&&(properties.has(e.localName!)||is(e,'sectPr')))assertDocx(!['t','drawing','pict','sdt','fldChar','fldSimple','instrText'].some(tag=>all(e,tag).length),'docxUnsupported');
  if(!is(e,'t')&&!is(e,'instrText')&&!['posOffset','align','pctWidth','pctHeight'].includes(e.localName??''))for(let i=0;i<e.childNodes.length;i++){const n=e.childNodes.item(i)!;if(n.nodeType===3||n.nodeType===4)assertDocx(!n.nodeValue?.trim(),'docxUnsupported');}scan.push(...children(e));}
 const blocks:WordBlock[]=[],flow:WordFlow[]=[],counters=new Map<string,number>();let offset=0;
 const add=(p:XmlElement)=>{const value=readParagraph(p,pkg,part,counters),index=blocks.length;blocks.push({...value,id:`${id}/p${index}`,offset});offset+=value.text.length+1;return index;};
 const blockNodes=children(root).flatMap(e=>{if(!is(e,'sdt'))return [e];assertDocx(pkg.desktop||kind==='header'||kind==='footer','docxField');return controlContent(e,pkg.desktop);});
 for(const e of blockNodes){
  if(is(e,'p'))flow.push({kind:'paragraph',block:add(e)});
  else if(is(e,'tbl')){const rows:number[][][]=[];for(const row of children(e)){if(is(row,'tblPr')||is(row,'tblGrid'))continue;assertDocx(is(row,'tr'),'docxUnsupported');const cells:number[][]=[];for(const cell of children(row)){if(is(cell,'trPr'))continue;if(is(cell,'tblPrEx')){const allowed=new Set(['tblW','jc','tblCellSpacing','tblInd','tblBorders','shd','tblLayout','tblCellMar','tblLook']);assertDocx(children(cell).every(p=>p.namespaceURI===WORD&&allowed.has(p.localName!))&&!all(cell,'t').length,'docxUnsupported');continue;}assertDocx(is(cell,'tc'),'docxUnsupported');const indices:number[]=[];for(const p of children(cell)){if(is(p,'tcPr')){assertDocx(pkg.desktop||!all(p,'vMerge').length,'docxUnsupported');continue;}assertDocx(is(p,'p'),'docxUnsupported');indices.push(add(p));}assertDocx(indices.length);cells.push(indices);}assertDocx(cells.length);rows.push(cells);}assertDocx(rows.length);const rowCells=children(e).filter(r=>is(r,'tr')).map(r=>children(r).filter(c=>is(c,'tc')).map(c=>layoutChildren(c,['tcPr'],pkg.desktop)));flow.push({kind:'table',rows,layout:layoutChildren(e,['tblPr','tblGrid']),rowSpans:pkg.desktop?mergedRows(rowCells,rows,blocks):undefined,cellLayout:rowCells});}
  else if(!is(e,'sectPr')&&!ignored.has(e.localName??''))throw new DocxError('docxUnsupported');
 }
 assertDocx(blocks.length>0&&blocks.length<=L.blocks,'docxResources');return {id,kind,noteId,blocks,flow,text:blocks.map(b=>b.text).join('\n')};
}
export async function readDocx(bytes:Uint8Array,signal:AbortSignal,desktop=false):Promise<WordDocument> {
 const files=await readWordZip(bytes,signal),pkg=inspectPackage(files,desktop);signal.throwIfAborted();
 for(const [path,bytes] of files)if(mediaPath.test(path)){
  const type=/\.png$/i.test(path)?'image/png':'image/jpeg',[width,height]=dimensions(bytes,type);
  pkg.media.set(path,{type,bytes,width,height});
 }
 const root=pkg.xml.get(pkg.main)!;assertDocx(is(root,'document'));const bodies=children(root).filter(e=>is(e,'body'));assertDocx(bodies.length===1&&children(root).length===1);
 assertDocx(desktop||all(root,'sectPr').length<=1,'docxUnsupported');const sect=desktop?checkSections(bodies[0]!):all(root,'sectPr')[0];const sections:WordSection[]=[readArea(bodies[0]!,pkg,'body',pkg.main,pkg.main)];
 const rels=pkg.relations.get(pkg.main)??[];const references=sections.flatMap(s=>s.blocks.flatMap(b=>b.runs.flatMap(r=>r.reference?[r.reference]:[])));
 for(const [path,part] of pkg.xml){
  let kind:WordSection['kind']|null=/^word\/header\d+\.xml$/.test(path)?'header':/^word\/footer\d+\.xml$/.test(path)?'footer':null;
  if(kind){const relation=rels.filter(r=>r.target===path&&r.type===kind);assertDocx(relation.length===1);const refs=all(root,`${kind}Reference`).filter(e=>e.getAttributeNS(REL,'id')===relation[0]!.id);assertDocx(refs.length===1,'docxUnsupported');const variant=attr(refs[0]!,'type');assertDocx(['default','first','even'].includes(variant));assertDocx(is(part,kind==='header'?'hdr':'ftr'));sections.push(readArea(part,pkg,kind,`${kind}:${variant}`,path));}
  if(path==='word/footnotes.xml'||path==='word/endnotes.xml'){
   kind=path.includes('footnotes')?'footnote':'endnote';assertDocx(rels.filter(r=>r.target===path&&r.type===`${kind}s`).length===1);assertDocx(is(part,`${kind}s`));const ids=new Set<number>();
   for(const note of children(part)){assertDocx(is(note,kind));if(attr(note,'type')==='separator'||attr(note,'type')==='continuationSeparator'){assertDocx(!all(note,'t').some(t=>t.textContent));continue;}const id=numeric(attr(note,'id'));assertDocx(!ids.has(id)&&references.some(r=>r.kind===kind&&r.id===id));ids.add(id);sections.push(readArea(note,pkg,kind,`${kind}:${id}`,path,id));}
  }
  await pause();signal.throwIfAborted();
 }
 for(const ref of references)assertDocx(sections.some(s=>s.kind===ref.kind&&s.noteId===ref.id));
 assertDocx(new Set(sections.map(s=>s.id)).size===sections.length);assertDocx(sections.length<=L.sections&&sections.reduce((n,s)=>n+s.text.length,0)<=L.text&&sections.reduce((n,s)=>n+s.blocks.length,0)<=L.blocks,'docxResources');
 // Jede Verwendung desselben sichtbaren Ausschnitts teilt den Pixelpuffer. Writer
 // und Endprüfer bearbeiten jeweils nur eine Verwendung gleichzeitig.
 const cache=new Map<string,Uint8Array>();let resident=0,largest=0;
 for(const {source,crop,image} of pkg.jobs){
  signal.throwIfAborted();const key=JSON.stringify([source,crop,image.width,image.height]);
  const cached=cache.get(key);if(cached){image.rgba=cached;continue;}
  const bytes=image.width*image.height*4;largest=Math.max(largest,bytes);
  reserve(2*(resident+bytes)+6*largest,imageWorkspace);
  const media=pkg.media.get(source)!;
  image.rgba=(await decodeMedia(media.bytes,media.type,{crop,width:image.width,height:image.height},imageWorkspace-2*resident)).rgba;
  cache.set(key,image.rgba);resident+=bytes;
 }
 let nextList=0;
 for(const section of sections){
  const ids=new Map<number,number>();
  for(const b of section.blocks)if(b.numbering){
   const from=b.numbering.id;if(!ids.has(from))ids.set(from,++nextList);
   b.numbering={...b.numbering,id:ids.get(from)!};
  }
 }
 const settings=pkg.xml.get('word/settings.xml');
 return {sections,removed:pkg.removed,pageLayout:sect?desktop?pageLayout(sect):layoutChildren(sect,['pgSz','pgMar','docGrid']):[],
  settings:settings?layoutChildren(settings,['defaultTabStop','autoHyphenation','hyphenationZone']):[]};
}

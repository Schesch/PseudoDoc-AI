import {checkDrawing,checkImagePixels,drawingNamespaces,type CheckedNode as Node} from './verify-word-image';
import {sectionImages,type LayoutNode,type WordImage,type WordList} from '../docx/types';
import type {GraphicChoices} from '../graphics/review';
import JSZip from 'jszip';
import {SaxesParser,type SaxesTagNS} from 'saxes';
import {WORD,REL,PACKAGE_REL,CONTENT,assertDocx,DOCX_LIMITS as L,type WordDocument,type WordMark,type WordSection} from '../docx/types';
const XML='http://www.w3.org/XML/1998/namespace';
const prefixUris:Record<string,string>={w:WORD,r:REL,wp:drawingNamespaces[0]!,a:drawingNamespaces[1]!,pic:drawingNamespaces[2]!};
function parseChecked(text:string):Node {
 const parser=new SaxesParser({xmlns:true}),stack:Node[]=[];let root:Node|undefined,count=0;
 parser.on('doctype',()=>{throw Error('doctype');});parser.on('processinginstruction',()=>{throw Error('instruction');});parser.on('comment',()=>{throw Error('comment');});
 parser.on('opentag',(tag:SaxesTagNS)=>{assertDocx(++count<=L.nodes&&stack.length<L.depth,'docxVerify');const attributes:Record<string,string>={};for(const a of Object.values(tag.attributes)){if(a.uri==='http://www.w3.org/2000/xmlns/'){const allowed=a.name==='xmlns'?([PACKAGE_REL,CONTENT].includes(a.value)&&!stack.length):
    a.prefix==='xmlns'&&Object.hasOwn(prefixUris,a.local)&&prefixUris[a.local]===a.value;
   assertDocx(allowed,'docxVerify');continue;}const key=`${a.uri}|${a.local}`;assertDocx(!(key in attributes),'docxVerify');attributes[key]=a.value;}
  const n:Node={name:tag.local,uri:tag.uri,attributes,children:[],text:''};if(stack.length)stack.at(-1)!.children.push(n);else{assertDocx(!root,'docxVerify');root=n;}stack.push(n);
 });
 const content=(text:string)=>{if(stack.length)stack.at(-1)!.text+=text;else assertDocx(!text.trim(),'docxVerify');};parser.on('text',content);parser.on('cdata',content);parser.on('closetag',()=>{stack.pop();});parser.write(text).close();assertDocx(root,'docxVerify');return root;
}
/** Eigene rohe ZIP-Inventur. Der Writer muss STORE liefern: keine Entpack-Bombe im Prüfer. */
async function inventory(bytes:Uint8Array,signal:AbortSignal){
 assertDocx(bytes.length>=22&&bytes.length<=L.total+100_000,'docxVerify');const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=(p:number)=>d.getUint16(p,true),u32=(p:number)=>d.getUint32(p,true),decode=new TextDecoder('utf-8',{fatal:true});let p=0;const local=new Map<string,{offset:number;size:number;crc:number}>();
 while(p+30<=bytes.length&&u32(p)===0x04034b50){signal.throwIfAborted();const start=p,flags=u16(p+6),size=u32(p+22),nameLength=u16(p+26),extra=u16(p+28);assertDocx((flags&~0x800)===0&&u16(p+8)===0&&u32(p+18)===size&&size<=L.part&&extra===0,'docxVerify');const name=decode.decode(bytes.subarray(p+30,p+30+nameLength));assertDocx(/^[A-Za-z0-9_\[\]./]+$/.test(name)&&!name.includes('..')&&!name.startsWith('/')&&!local.has(name)&&local.size<L.entries,'docxVerify');p+=30+nameLength;assertDocx(p+size<=bytes.length,'docxVerify');local.set(name,{offset:start,size,crc:u32(start+14)});p+=size;}
 const central=p,seen=new Set<string>();while(p+46<=bytes.length&&u32(p)===0x02014b50){const nl=u16(p+28),extra=u16(p+30),comment=u16(p+32),name=decode.decode(bytes.subarray(p+46,p+46+nl)),entry=local.get(name);assertDocx(entry&&!seen.has(name)&&u16(p+8)===u16(entry.offset+6)&&u16(p+10)===0&&u32(p+20)===entry.size&&u32(p+24)===entry.size&&u32(p+16)===entry.crc&&u32(p+42)===entry.offset&&extra===0&&comment===0&&u16(p+34)===0,'docxVerify');seen.add(name);p+=46+nl;}
 assertDocx(p+22===bytes.length&&u32(p)===0x06054b50&&u16(p+4)===0&&u16(p+6)===0&&u16(p+8)===local.size&&u16(p+10)===local.size&&u32(p+16)===central&&u32(p+12)===p-central&&u16(p+20)===0&&seen.size===local.size,'docxVerify');
 const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});assertDocx(Object.keys(zip.files).length===local.size,'docxVerify');const out=new Map<string,Node>(),media=new Map<string,Uint8Array>();for(const name of local.keys()){signal.throwIfAborted();const raw=await zip.file(name)!.async('uint8array');if(/^word\/media\/image[1-9]\d*\.png$/.test(name))media.set(name,raw);else out.set(name,parseChecked(decode.decode(raw)));}return {files:out,media};
}
function attributes(n:Node,expected:Record<string,string>={}){assertDocx(JSON.stringify(Object.entries(n.attributes).sort())===JSON.stringify(Object.entries(expected).sort()),'docxVerify');}
function wordTree(n:Node,images:Map<string,WordImage>,parent='') {
 if(n.name==='drawing'){
  const frame=n.children[0],docPr=frame?.children.find(c=>c.name==='docPr'),image=images.get('image'+docPr?.attributes['|id']);
  assertDocx(image,'docxVerify');checkDrawing(n,image);return;
 }
 if(n.name==='fldSimple'){
  const code=n.attributes[WORD+'|instr'];assertDocx(n.uri===WORD&&(code==='PAGE'||code==='NUMPAGES')&&!n.text&&n.children.length===1,'docxVerify');attributes(n,{[WORD+'|instr']:code});
  const r=n.children[0]!,t=r.children[0];assertDocx(r.uri===WORD&&r.name==='r'&&!r.text&&r.children.length===1&&t?.name==='t'&&t.text==='1','docxVerify');attributes(r);wordTree(t,images,'r');return;
 }
 assertDocx(n.uri===WORD&&!n.text.trim()||n.uri===WORD&&n.name==='t','docxVerify');
 const grammar:Record<string,string[]>={document:['body'],body:['p','tbl','sectPr'],hdr:['p','tbl'],ftr:['p','tbl'],footnotes:['footnote'],endnotes:['endnote'],footnote:['p','tbl'],endnote:['p','tbl'],p:['pPr','r','fldSimple'],numPr:['ilvl','numId'],pPr:['sectPr','numPr','jc','keepLines','keepNext','pageBreakBefore','widowControl','contextualSpacing','pBdr','tabs','spacing','ind','rPr'],tabs:['tab'],pBdr:['top','left','bottom','right','between','bar'],r:['drawing','rPr','t','tab','br','footnoteReference','endnoteReference','footnoteRef','endnoteRef'],rPr:['u','strike','highlight','vertAlign','b','i','lang','sz','color','rFonts'],tbl:['tblPr','tblGrid','tr'],tblPr:['tblBorders','tblW','jc','tblLayout','shd'],tblGrid:['gridCol'],tcPr:['vMerge','vAlign','tcW','gridSpan','tcBorders','shd'],tcBorders:['top','left','start','bottom','right','end','insideH','insideV'],tblBorders:['top','left','start','bottom','right','end','insideH','insideV'],tr:['tc'],tc:['tcPr','p'],cols:['col'],sectPr:['type','cols','headerReference','footerReference','pgSz','pgMar','titlePg','docGrid'],settings:['defaultTabStop','autoHyphenation','hyphenationZone','evenAndOddHeaders']};
 const allowed=grammar[n.name]??[];assertDocx(n.children.every(c=>allowed.includes(c.name)),'docxVerify');
 if(n.name==='r'){
  const content=n.children.filter(c=>c.name!=='rPr'),props=n.children.filter(c=>c.name==='rPr');
  assertDocx(content.length&&props.length<=1&&(!props.length||props[0]===n.children[0]),'docxVerify');
  const structural=content.some(c=>!['t','tab','br'].includes(c.name)||c.name==='br'&&c.attributes[WORD+'|type']==='page');
  if(structural)assertDocx(content.length===1&&!props.length,'docxVerify');
  else assertDocx(content.map(visible).join('').length>0,'docxVerify');
 }
 if(n.name==='t'){attributes(n,{[`${XML}|space`]:'preserve'});assertDocx(parent==='r'&&!n.children.length,'docxVerify');}
 else if(n.name==='tab'&&parent==='tabs'){/* positionsgenaue Layoutkontrolle */}
 else if(n.name==='br'&&Object.keys(n.attributes).length)attributes(n,{[WORD+'|type']:'page'});
 else if(['footnote','endnote','footnoteReference','endnoteReference'].includes(n.name)){const id=n.attributes[`${WORD}|id`];assertDocx(id&&/^\d+$/.test(id),'docxVerify');attributes(n,{[`${WORD}|id`]:id});}
 else if(['headerReference','footerReference'].includes(n.name)){const id=n.attributes[`${REL}|id`]!,type=n.attributes[`${WORD}|type`]!;assertDocx(['default','first','even'].includes(type)&&/^(header|footer)\d+$/.test(id),'docxVerify');attributes(n,{[`${REL}|id`]:id,[`${WORD}|type`]:type});}
 else if(['type','cols','col','u','strike','highlight','vertAlign','vMerge','vAlign','pgSz','pgMar','top','left','start','bottom','right','end','insideH','insideV','lang','docGrid','defaultTabStop','autoHyphenation','hyphenationZone','contextualSpacing','numId','ilvl','spacing','ind','rFonts','sz','color','keepLines','keepNext','widowControl','pageBreakBefore','between','bar','gridCol','gridSpan','tblW','tcW','jc','shd','tblLayout'].includes(n.name)){/* Werte unten positionsgenau gegen das Eingangsmodell prüfen. */}
 else attributes(n);
 for(const child of n.children)wordTree(child,images,n.name);
}
function visible(n:Node):string {if(['pPr','rPr','tcPr','tblPr','tblGrid'].includes(n.name))return '';if(n.name==='drawing')return '\x01image'+n.children[0]!.children.find(c=>c.name==='docPr')!.attributes['|id']+'\x02';if(n.name==='fldSimple')return '\x03'+n.attributes[WORD+'|instr']+'\x04';if(n.name==='br'&&n.attributes[WORD+'|type']==='page')return '\f';if(n.name==='t')return n.text;if(n.name==='tab')return '\t';if(n.name==='br')return '\n';if(n.name==='footnoteReference'||n.name==='endnoteReference')return `[${n.name==='footnoteReference'?'F':'E'}${n.attributes[`${WORD}|id`]}]`;return (n.listPrefix??'')+n.children.map(visible).join('');}
function outline(n:Node):unknown[]{return n.children.filter(c=>c.name==='p'||c.name==='tbl').map(c=>c.name==='p'?visible(c):c.children.filter(r=>r.name==='tr').map(r=>r.children.map(cell=>cell.children.filter(p=>p.name==='p').map(visible))));}
function checkLayout(actual:Node[],expected:readonly LayoutNode[]){
 assertDocx(actual.length===expected.length,'docxVerify');
 actual.forEach((n,i)=>{const e=expected[i]!;assertDocx(n.uri===WORD&&n.name===e.name&&!n.text,'docxVerify');
  attributes(n,Object.fromEntries(Object.entries(e.attributes).map(([k,v])=>[WORD+'|'+k,v])));checkLayout(n.children,e.children);
 });
}
function verifyLayout(container:Node,section:WordSection,marks:readonly WordMark[],lists:Map<number,WordList>){
 const blocks=container.children.filter(n=>n.name==='p'||n.name==='tbl');
 const para=(p:Node,index:number)=>{
  const block=section.blocks[index]!,layout=block.layout??[];
  const list=block.numbering&&lists.has(block.numbering.id)?block.numbering:undefined;
  const props=[...layout];
  if(list){
   const at=props.findIndex(n=>!['keepNext','keepLines','pageBreakBefore','widowControl'].includes(n.name));
   props.splice(at<0?props.length:at,0,{name:'numPr',attributes:{},children:[
    {name:'ilvl',attributes:{val:'0'},children:[]},{name:'numId',attributes:{val:String(list.id)},children:[]}]});
   p.listPrefix=list.prefix;
  }
  checkLayout(p.children.filter(n=>n.name==='pPr'),props.length?[{name:'pPr',attributes:{},children:props}]:[]);
  let pos=block.offset+(list?.prefix.length??0);const styles:LayoutNode[][]=[];
  for(const run of block.runs){
   const format:LayoutNode[]=[...run.bold?[{name:'b',attributes:{},children:[]}]:[],...run.italic?[{name:'i',attributes:{},children:[]}]:[],...run.format??[]];
   for(let i=0;i<run.text.length;i++)styles.push(format);
  }
  const runs=p.children.filter(c=>c.name==='r'||c.name==='fldSimple');
  for(const [indexInParagraph,r] of runs.entries()){
   const val=visible(r);
   if(!val){
    assertDocx(index===0&&indexInParagraph===0&&['footnote','endnote'].includes(section.kind)&&r.children[0]?.name===section.kind+'Ref','docxVerify');
    continue;
   }
   const redacted=r.name==='r'&&pos<block.offset+block.text.length&&marks.some(m=>m.start<=pos&&m.end>pos);
   if(r.children.some(n=>['t','br','tab'].includes(n.name))&&val!=='\f'){
    const props=r.children.filter(n=>n.name==='rPr'),source=styles[pos-block.offset]??[];
    const format=redacted?[{name:'b',attributes:{},children:[]},...source.filter(n=>n.name!=='b'&&n.name!=='i')]:source;
    checkLayout(props,format.length?[{name:'rPr',attributes:{},children:format}]:[]);
    if(!redacted)for(let i=1;i<val.length;i++)checkLayout(props[0]?.children??[],styles[pos-block.offset+i]??[]);
   }
   if(redacted){let end=pos;for(const m of [...marks].sort((a,b)=>a.start-b.start))if(m.start<=end&&m.end>end)end=m.end;pos=end;}
   else pos+=val.startsWith('\x01')?1:val.length;
  }
  assertDocx(pos===block.offset+block.text.length,'docxVerify');
 };
 const border:LayoutNode={name:'tblPr',attributes:{},children:[{name:'tblBorders',attributes:{},children:['top','left','bottom','right','insideH','insideV'].map(name=>({name,attributes:{val:'single',sz:'4'},children:[]}))}]};
 section.flow.forEach((f,i)=>{const node=blocks[i]!;
  if(f.kind==='paragraph'){para(node,f.block);return;}
  checkLayout(node.children.filter(n=>n.name!=='tr'),f.layout?.length?f.layout:[border]);
  node.children.filter(n=>n.name==='tr').forEach((r,j)=>r.children.forEach((cell,k)=>{
   checkLayout(cell.children.filter(n=>n.name!=='p'),f.cellLayout?.[j]?.[k]??[]);
   cell.children.filter(n=>n.name==='p').forEach((p,l)=>para(p,f.rows[j]![k]![l]!));
  }));
 });
}
function expected(section:WordSection,index:number,marks:readonly WordMark[]) {
 // Eigene Zeichenmaske statt Ersetzungs-/Run-Algorithmus des Writers.
 const text=(b:WordSection['blocks'][number])=>{const mask=new Uint8Array(b.text.length);for(const m of marks.filter(m=>m.section===index)){for(let i=Math.max(m.start-b.offset,0);i<Math.min(m.end-b.offset,mask.length);i++)mask[i]=1;}const refs=new Map<number,string>();let offset=0;for(const r of b.runs){if(r.image)refs.set(offset,'\x01'+r.image.id+'\x02');
  if(r.field){refs.set(offset,'\x03'+r.field+'\x04');for(let k=1;k<r.text.length;k++)refs.set(offset+k,'');}
  offset+=r.text.length;}
 let value='',inside=false;for(let i=0;i<b.text.length;i++){if(mask[i]){if(!inside)value+='████';inside=true;}else{value+=refs.get(i)??b.text[i];inside=false;}}return value;};
 return section.flow.map(f=>f.kind==='paragraph'?text(section.blocks[f.block]!):f.rows.map(row=>row.map(cell=>cell.map(i=>text(section.blocks[i]!)))));
}
export async function verifyDocx(bytes:Uint8Array,original:WordDocument,marks:readonly WordMark[],signal:AbortSignal,choices:GraphicChoices={}):Promise<void>{
 try{
  for(const m of marks){const section=original.sections[m.section];assertDocx(Number.isInteger(m.section)&&section&&Number.isInteger(m.start)&&Number.isInteger(m.end)&&m.start>=0&&m.end>m.start&&m.end<=section.text.length&&section.text.slice(m.start,m.end)===m.text,'docxVerify');const b=section.blocks.find(b=>m.start>=b.offset&&m.end<=b.offset+b.text.length);assertDocx(b,'docxVerify');let pos=b.offset;for(const run of b.runs){assertDocx(!(run.reference||run.image||run.field||run.pageBreak)||m.end<=pos||m.start>=pos+run.text.length,'docxVerify');pos+=run.text.length;}for(const at of [m.start,m.end]){const code=section.text.charCodeAt(at);assertDocx(!(code>=0xdc00&&code<=0xdfff),'docxVerify');}}
  const {files,media}=await inventory(bytes,signal);const expectedFiles=new Set(['[Content_Types].xml','_rels/.rels','word/document.xml','word/_rels/document.xml.rels']);const stories=new Map<string,{section:WordSection;index:number}[]>();let h=0,f=0;
  original.sections.forEach((section,index)=>{const path=section.kind==='body'?'word/document.xml':section.kind==='header'?`word/header${++h}.xml`:section.kind==='footer'?`word/footer${++f}.xml`:`word/${section.kind}s.xml`;expectedFiles.add(path);stories.set(path,[...(stories.get(path)??[]),{section,index}]);});
  const images=new Map<string,WordImage>(),imageTargets=new Map<string,WordImage[]>();
  for(const [path,areas] of stories){
   const pics=areas.flatMap(({section})=>sectionImages(section));if(!pics.length)continue;
   const relPath=path.replace('word/','word/_rels/')+'.rels';expectedFiles.add(relPath);imageTargets.set(relPath,pics);
   for(const im of pics){
    const png=media.get('word/media/'+im.id+'.png');
    assertDocx(png&&!images.has(im.id),'docxVerify');images.set(im.id,im);checkImagePixels(png,im,choices[im.id]);
   }
  }
  assertDocx(images.size===media.size,'docxVerify');
  const lists=new Map<number,WordList>(),literal=new Set<number>();
  original.sections.forEach((story,i)=>story.blocks.forEach(b=>{if(!b.numbering)return;lists.set(b.numbering.id,b.numbering);
   if(marks.some(m=>m.section===i&&m.end>b.offset&&m.start<b.offset+b.numbering!.prefix.length))literal.add(b.numbering.id);
  }));
  for(const id of literal)lists.delete(id);
  if(lists.size){
   const n=files.get('word/numbering.xml');assertDocx(n,'docxVerify');expectedFiles.add('word/numbering.xml');
   const node=(name:string,attributes:Record<string,string>={},children:LayoutNode[]=[]):LayoutNode=>({name,attributes,children});
   const abstracts=[...lists.values()].map(l=>node('abstractNum',{abstractNumId:String(l.id)},[node('multiLevelType',{val:'singleLevel'}),node('lvl',{ilvl:'0'},[
    node('start',{val:String(l.start)}),node('numFmt',{val:l.format}),node('lvlText',{val:l.template}),node('lvlJc',{val:'left'})])]));
   const nums=[...lists.keys()].map(id=>node('num',{numId:String(id)},[node('abstractNumId',{val:String(id)})]));
   checkLayout([n],[node('numbering',{},[...abstracts,...nums])]);
  }
  const even=original.sections.some(s=>s.id.endsWith(':even')),hasSettings=even||!!original.settings?.length;if(hasSettings)expectedFiles.add('word/settings.xml');assertDocx(files.size===expectedFiles.size&&[...files.keys()].every(p=>expectedFiles.has(p)),'docxVerify');
  for(const [path,root] of files){if(path==='[Content_Types].xml'||path==='word/numbering.xml'||path.endsWith('.rels'))continue;wordTree(root,images);}
  for(const [path,areas] of stories){const root=files.get(path)!;const kind=areas[0]!.section.kind;assertDocx(root.name===(kind==='body'?'document':kind==='header'?'hdr':kind==='footer'?'ftr':`${kind}s`),'docxVerify');const containers=kind==='body'?root.children:kind==='footnote'||kind==='endnote'?root.children:[root];assertDocx(containers.length===areas.length,'docxVerify');for(let i=0;i<areas.length;i++){const area=areas[i]!,container=containers[i]!;verifyLayout(container,area.section,marks.filter(m=>m.section===area.index),lists);if(area.section.noteId!==undefined)assertDocx(container.attributes[`${WORD}|id`]===String(area.section.noteId),'docxVerify');assertDocx(JSON.stringify(outline(container))===JSON.stringify(expected(area.section,area.index,marks)),'docxVerify');}}
  const types=files.get('[Content_Types].xml')!;assertDocx(types.uri===CONTENT&&types.name==='Types'&&!types.text.trim(),'docxVerify');attributes(types);const declared=new Set<string>();for(const t of types.children){assertDocx(t.uri===CONTENT&&!t.children.length&&!t.text.trim(),'docxVerify');if(t.name==='Default'&&t.attributes['|Extension']==='png'){assertDocx(images.size&&!declared.has('png'),'docxVerify');attributes(t,{'|Extension':'png','|ContentType':'image/png'});declared.add('png');}else if(t.name==='Default'){attributes(t,{'|Extension':'rels','|ContentType':'application/vnd.openxmlformats-package.relationships+xml'});assertDocx(!declared.has('rels'),'docxVerify');declared.add('rels');}else{assertDocx(t.name==='Override','docxVerify');const path=t.attributes['|PartName']?.slice(1);assertDocx(path&&stories.has(path)||path==='word/settings.xml'&&hasSettings||path==='word/numbering.xml'&&lists.size,'docxVerify');const kind=stories.get(path!)?.[0]?.section.kind;const suffix=path==='word/numbering.xml'?'numbering+xml':path==='word/settings.xml'?'settings+xml':kind==='body'?'document.main+xml':kind==='header'||kind==='footer'?`${kind}+xml`:`${kind}s+xml`;attributes(t,{'|PartName':`/${path}`,'|ContentType':`application/vnd.openxmlformats-officedocument.wordprocessingml.${suffix}`});assertDocx(!declared.has(path!),'docxVerify');declared.add(path!);}}
  assertDocx(declared.size===stories.size+1+Number(hasSettings)+Number(lists.size>0)+Number(images.size>0),'docxVerify');
  for(const path of new Set(['_rels/.rels','word/_rels/document.xml.rels',...imageTargets.keys()])){const root=files.get(path)!;assertDocx(root.uri===PACKAGE_REL&&root.name==='Relationships'&&!root.text.trim(),'docxVerify');attributes(root);const found=new Set<string>();for(const r of root.children){assertDocx(r.uri===PACKAGE_REL&&r.name==='Relationship'&&!r.children.length&&!r.text.trim(),'docxVerify');const target=r.attributes['|Target']!,id=r.attributes['|Id']!,type=r.attributes['|Type']!;const resolved=path==='_rels/.rels'?target:`word/${target}`;assertDocx(!found.has(target),'docxVerify');found.add(target);
    if(type===REL+'/image'){
     assertDocx(imageTargets.get(path)?.some(im=>im.id===id&&target==='media/'+im.id+'.png')&&media.has(resolved),'docxVerify');
     attributes(r,{'|Id':id,'|Type':REL+'/image','|Target':target});continue;
    }
    assertDocx(files.has(resolved),'docxVerify');if(path==='_rels/.rels')attributes(r,{'|Id':'document','|Type':`${REL}/officeDocument`,'|Target':'word/document.xml'});else{const stem=target.replace(/\.xml$/,'');assertDocx(id===stem&&['header','footer','footnotes','endnotes','settings','numbering'].some(k=>stem===k||new RegExp(`^${k}\\d+$`).test(stem)),'docxVerify');attributes(r,{'|Id':id,'|Type':`${REL}/${stem.replace(/\d+$/,'')}`,'|Target':target});}}
   assertDocx(found.size===(path==='_rels/.rels'?1:path==='word/_rels/document.xml.rels'?stories.size-1+Number(hasSettings)+Number(lists.size>0):0)+(imageTargets.get(path)?.length??0),'docxVerify');}
  const body=files.get('word/document.xml')!.children[0]!;assertDocx(body.name==='body'&&body.children.filter(n=>n.name==='sectPr').length===1&&body.children.at(-1)!.name==='sectPr','docxVerify');const refs=body.children.at(-1)!.children;let hi=0,fi=0;const expectedRefs=original.sections.filter(s=>s.kind==='header'||s.kind==='footer').map(s=>({name:`${s.kind}Reference`,id:`${s.kind}${s.kind==='header'?++hi:++fi}`,type:s.id.split(':')[1]}));checkLayout(refs.filter(n=>!['headerReference','footerReference','titlePg'].includes(n.name)),original.pageLayout??[]);const actualRefs=refs.filter(r=>r.name==='headerReference'||r.name==='footerReference').map(r=>({name:r.name,id:r.attributes[`${REL}|id`],type:r.attributes[`${WORD}|type`]}));assertDocx(JSON.stringify(actualRefs)===JSON.stringify(expectedRefs)&&refs.filter(r=>r.name==='titlePg').length===Number(original.sections.some(s=>s.id.endsWith(':first'))),'docxVerify');
  if(hasSettings)checkLayout(files.get('word/settings.xml')!.children,[...original.settings??[],...even?[{name:'evenAndOddHeaders',attributes:{},children:[]}]:[]]);signal.throwIfAborted();
 }catch(error){if(signal.aborted)throw error;throw new Error('docxVerify');}
}

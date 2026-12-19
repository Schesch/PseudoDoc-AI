import {layoutXml} from './layout';
import {drawingXml,outputMedia} from './write-images';
import type {GraphicChoices} from '../graphics/review';
import {sectionImages} from './types';
import JSZip from 'jszip';
import {WORD,REL,PACKAGE_REL,CONTENT,assertDocx,type WordDocument,type WordList,type WordMark,type WordRun,type WordSection} from './types';
export const REDACTED='████';
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function validateMarks(doc:WordDocument,marks:readonly WordMark[]) {
 for(const m of marks){const section=doc.sections[m.section];assertDocx(section&&Number.isInteger(m.start)&&Number.isInteger(m.end)&&m.start>=0&&m.end>m.start&&m.end<=section.text.length&&section.text.slice(m.start,m.end)===m.text,'docxRange');
  const block=section.blocks.find(b=>m.start>=b.offset&&m.end<=b.offset+b.text.length);assertDocx(block,'docxRange');
  assertDocx(!/[\uDC00-\uDFFF]/.test(section.text[m.start]??'')&&!/[\uDC00-\uDFFF]/.test(section.text[m.end]??''),'docxRange');
  let pos=block.offset;for(const r of block.runs){assertDocx(!(r.reference||r.field||r.image||r.pageBreak)||m.end<=pos||m.start>=pos+r.text.length,'docxRange');pos+=r.text.length;}
 }
}
function redactRuns(runs:WordRun[],offset:number,marks:readonly WordMark[]):WordRun[]{
 const ranges=marks.filter(m=>m.start>=offset&&m.end<=offset+runs.reduce((n,r)=>n+r.text.length,0)).sort((a,b)=>a.start-b.start);const merged:{start:number;end:number}[]=[];for(const r of ranges){const last=merged.at(-1);if(last&&r.start<=last.end)last.end=Math.max(last.end,r.end);else merged.push({start:r.start,end:r.end});}
 const out:WordRun[]=[];let pos=offset;
 for(const run of runs){let cursor=pos;const end=pos+run.text.length;for(const m of merged){if(m.end<=cursor||m.start>=end)continue;if(m.start>cursor)out.push({...run,text:run.text.slice(cursor-pos,m.start-pos)});if(m.start>=pos)out.push({text:REDACTED,bold:true,format:run.format});cursor=Math.min(end,m.end);}if(cursor<end)out.push({...run,text:run.text.slice(cursor-pos)});pos=end;}
 return out;
}
export async function writeDocx(doc:WordDocument,marks:readonly WordMark[],signal:AbortSignal,choices:GraphicChoices={}):Promise<Uint8Array>{
 validateMarks(doc,marks);signal.throwIfAborted();const zip=new JSZip(),types:{path:string;type:string}[]=[],rels:{id:string;type:string;target:string}[]=[];let header=0,footer=0;const headerRefs:string[]=[];
 const add=(path:string,root:string,body:string,type:string)=>{zip.file(path,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${root} xmlns:w="${WORD}" xmlns:r="${REL}">${body}</w:${root}>`,{createFolders:false,date:new Date('2000-01-01T00:00:00Z')});types.push({path,type});};
 const runXml=(r:WordRun)=>r.image?drawingXml(r.image):r.pageBreak?'<w:r><w:br w:type="page"/></w:r>':r.field?`<w:fldSimple w:instr="${r.field}"><w:r><w:t xml:space="preserve">1</w:t></w:r></w:fldSimple>`:r.reference?`<w:r><w:${r.reference.kind}Reference w:id="${r.reference.id}"/></w:r>`:`<w:r>${r.bold||r.italic||r.format?.length?`<w:rPr>${r.bold?'<w:b/>':''}${r.italic?'<w:i/>':''}${layoutXml(r.format??[])}</w:rPr>`:''}${r.text.split(/([\t\n])/).map(s=>s==='\t'?'<w:tab/>':s==='\n'?'<w:br/>':`<w:t xml:space="preserve">${escape(s)}</w:t>`).join('')}</w:r>`;
 const lists=new Map<number,WordList>(),literal=new Set<number>();
 doc.sections.forEach((s,i)=>s.blocks.forEach(b=>{
  const list=b.numbering;if(!list)return;
  lists.set(list.id,list);
  if(marks.some(m=>m.section===i&&m.start<b.offset+list.prefix.length&&m.end>b.offset))literal.add(list.id);
 }));
 for(const id of literal)lists.delete(id);
 if(lists.size){
  const abstracts=[...lists.values()].map(l=>`<w:abstractNum w:abstractNumId="${l.id}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="${l.start}"/><w:numFmt w:val="${l.format}"/><w:lvlText w:val="${escape(l.template)}"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum>`);
  const instances=[...lists.keys()].map(id=>`<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`);
  add('word/numbering.xml','numbering',abstracts.join('')+instances.join(''),'numbering+xml');
  rels.push({id:'numbering',type:'numbering',target:'numbering.xml'});
 }
 const area=(section:WordSection)=>{const s=doc.sections.indexOf(section);const paragraph=(index:number)=>{
  const b=section.blocks[index]!,native=b.numbering&&lists.has(b.numbering.id)?b.numbering:undefined;
  const props=b.layout??[],num=native?`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${native.id}"/></w:numPr>`:'';
  const early=props.filter(n=>['keepNext','keepLines','pageBreakBefore','widowControl'].includes(n.name));
  const pr=layoutXml(early)+num+layoutXml(props.filter(n=>!early.includes(n)));
  const runs=native?b.runs.slice(1):b.runs,offset=b.offset+(native?.prefix.length??0);
  return `<w:p>${pr?'<w:pPr>'+pr+'</w:pPr>':''}${redactRuns(runs,offset,marks.filter(m=>m.section===s)).map(runXml).join('')}</w:p>`;
 };return section.flow.map(f=>f.kind==='paragraph'?paragraph(f.block):`<w:tbl>${f.layout?.length?layoutXml(f.layout):'<w:tblPr><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(v=>`<w:${v} w:val="single" w:sz="4"/>`).join('')+'</w:tblBorders></w:tblPr>'}${f.rows.map((row,j)=>`<w:tr>${row.map((cell,k)=>`<w:tc>${layoutXml(f.cellLayout?.[j]?.[k]??[])}${cell.map(paragraph).join('')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`).join('');};
 for(const section of doc.sections){if(section.kind!=='header'&&section.kind!=='footer')continue;const index=section.kind==='header'?++header:++footer,path=`word/${section.kind}${index}.xml`,id=`${section.kind}${index}`;add(path,section.kind==='header'?'hdr':'ftr',area(section),`${section.kind}+xml`);rels.push({id,type:section.kind,target:`${section.kind}${index}.xml`});headerRefs.push(`<w:${section.kind}Reference w:type="${section.id.split(':')[1]}" r:id="${id}"/>`);}
 for(const kind of ['footnote','endnote'] as const){const sections=doc.sections.filter(s=>s.kind===kind);if(!sections.length)continue;add(`word/${kind}s.xml`,`${kind}s`,sections.map(s=>`<w:${kind} w:id="${s.noteId}">${area(s).replace(/<w:p>(<w:pPr>.*?<\/w:pPr>)?/,`$&<w:r><w:${kind}Ref/></w:r>`)}</w:${kind}>`).join(''),`${kind}s+xml`);rels.push({id:`${kind}s`,type:`${kind}s`,target:`${kind}s.xml`});}
 const title=doc.sections.some(s=>s.id.endsWith(':first'));add('word/document.xml','document',`<w:body>${area(doc.sections[0]!)}<w:sectPr>${headerRefs.join('')}${layoutXml((doc.pageLayout??[]).filter(n=>n.name!=='docGrid'))}${title?'<w:titlePg/>':''}${layoutXml((doc.pageLayout??[]).filter(n=>n.name==='docGrid'))}</w:sectPr></w:body>`,'document.main+xml');
 const even=doc.sections.some(s=>s.id.endsWith(':even'));
 if(even||doc.settings?.length){add('word/settings.xml','settings',layoutXml(doc.settings??[])+(even?'<w:evenAndOddHeaders/>':''),'settings+xml');rels.push({id:'settings',type:'settings',target:'settings.xml'});}
 const headerPaths={header:0,footer:0};
 const mediaRels=new Map<string,string[]>();
 let count=0,mediaBytes=0;
 for(const section of doc.sections){
  const path=section.kind==='body'?'document':section.kind==='header'||section.kind==='footer'?section.kind+(++headerPaths[section.kind]):section.kind+'s';
  for(const image of sectionImages(section)){
   signal.throwIfAborted();mediaBytes+=outputMedia(zip,image,choices);assertDocx(mediaBytes<=24_000_000,'docxResources');count++;
   if(path==='document')rels.push({id:image.id,type:'image',target:'media/'+image.id+'.png'});
   else{const list=mediaRels.get(path)??[];list.push(`<Relationship Id="${image.id}" Type="${REL}/image" Target="media/${image.id}.png"/>`);mediaRels.set(path,list);}
  }
 }
 const opts={createFolders:false,date:new Date('2000-01-01T00:00:00Z')};
 for(const [path,list] of mediaRels)zip.file('word/_rels/'+path+'.xml.rels',`<Relationships xmlns="${PACKAGE_REL}">${list.join('')}</Relationships>`,opts);
 zip.file('[Content_Types].xml',`<Types xmlns="${CONTENT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${count?'<Default Extension="png" ContentType="image/png"/>':''}${types.map(t=>`<Override PartName="/${t.path}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t.type}"/>`).join('')}</Types>`,opts);
 zip.file('_rels/.rels',`<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="document" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,opts);
 zip.file('word/_rels/document.xml.rels',`<Relationships xmlns="${PACKAGE_REL}">${rels.map(r=>`<Relationship Id="${r.id}" Type="${REL}/${r.type}" Target="${r.target}"/>`).join('')}</Relationships>`,opts);
 const bytes=await zip.generateAsync({type:'uint8array',compression:'STORE'});signal.throwIfAborted();return bytes;
}

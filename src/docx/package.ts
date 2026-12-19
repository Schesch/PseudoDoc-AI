import {standardPart,standardRelation} from './desktop-layout';
import {parseXml,children,all,type XmlElement} from './xml';
import {type WordImage,WORD,REL,PACKAGE_REL,CONTENT,assertDocx,DocxError} from './types';
export interface Relation {id:string;type:string;target:string;external:boolean}
export interface WordPackage {desktop:boolean;media:Map<string,{bytes:Uint8Array;type:string;width:number;height:number}>;jobs:{source:string;crop:import('./png-rows').Crop;image:WordImage}[];occurrences:number;xml:Map<string,XmlElement>;relations:Map<string,Relation[]>;main:string;removed:string[]}
const wordType='application/vnd.openxmlformats-officedocument.wordprocessingml.';
const allowedParts=/^(?:\[Content_Types\]\.xml|_rels\/\.rels|word\/(?:document|header\d+|footer\d+|footnotes|endnotes|comments(?:Extended|Extensible|Ids)?|people|styles|numbering|settings|webSettings|fontTable)\.xml|word\/theme\/theme\d+\.xml|word\/_rels\/[A-Za-z0-9]+\.xml\.rels|docProps\/(?:core|app|custom)\.xml|docProps\/thumbnail\.(?:jpeg|jpg|png)|customXml\/(?:item\d+\.xml|itemProps\d+\.xml|_rels\/item\d+\.xml\.rels)|word\/glossary\/(?:document|styles|settings|fontTable|webSettings|numbering)\.xml|word\/glossary\/_rels\/document\.xml\.rels)$/;
const relationTypes=new Set(['image','officeDocument','header','footer','footnotes','endnotes','styles','numbering','settings','webSettings','fontTable','theme','comments','commentsExtended','commentsExtensible','commentsIds','people','hyperlink','customXml','customXmlProps','glossaryDocument','extended-properties','custom-properties','metadata/core-properties','metadata/thumbnail']);
export function relationshipSource(path:string){if(path==='_rels/.rels')return '';const m=path.match(/^(.*)\/_rels\/([^/]+)\.rels$/);assertDocx(m);return `${m[1]}/${m[2]}`;}
export function resolveTarget(source:string,target:string){assertDocx(target&&!/[\\%?#:\x00-\x20]/.test(target));const parts=target.startsWith('/')?[]:source.split('/').slice(0,-1);for(const s of target.replace(/^\//,'').split('/')){if(s==='..'){assertDocx(parts.length);parts.pop();}else if(s!=='.'){assertDocx(s);parts.push(s);}}return parts.join('/');}
export const mediaPath=/^word\/media\/[a-zA-Z0-9_.-]+\.(?:png|jpe?g)$/i;
export function inspectPackage(files:Map<string,Uint8Array>,desktop=false):WordPackage {
 const xml=new Map<string,XmlElement>(),relations=new Map<string,Relation[]>(),removed=new Set<string>();
 for(const [path,bytes] of files){
  if(/vba|activeX|embeddings|_xmlsignatures|encryption|EncryptedPackage/i.test(path))throw new DocxError('docxActive');
  if(mediaPath.test(path))continue;
  assertDocx(allowedParts.test(path)||desktop&&path==='word/stylesWithEffects.xml','docxUnsupported');
  if(path.startsWith('docProps/thumbnail.')){removed.add('metadata');continue;}
  const root=parseXml(bytes).documentElement!;xml.set(path,desktop?standardPart(root):root);
  if(/(?:docProps|customXml|glossary|comments|people)/.test(path))removed.add(path.startsWith('docProps')?'metadata':path.includes('comments')?'comments':'extraData');
 }
 const types=xml.get('[Content_Types].xml');assertDocx(types?.namespaceURI===CONTENT&&types.localName==='Types');const overrides=new Map<string,string>(),defaults=new Map<string,string>();
 for(const e of children(types)){assertDocx(e.namespaceURI===CONTENT);if(e.localName==='Override'){const p=e.getAttribute('PartName')??'';assertDocx(p.startsWith('/')&&!overrides.has(p.slice(1))&&files.has(p.slice(1)));overrides.set(p.slice(1),e.getAttribute('ContentType')??'');}else if(e.localName==='Default'){const ext=e.getAttribute('Extension')??'';assertDocx(ext&&!defaults.has(ext));defaults.set(ext,e.getAttribute('ContentType')??'');}else throw new DocxError('docxInvalid');}
 for(const path of files.keys()){if(path==='[Content_Types].xml')continue;const type=overrides.get(path)??defaults.get(path.split('.').at(-1)!);if(mediaPath.test(path))assertDocx(type===(/\.png$/i.test(path)?'image/png':'image/jpeg'),'docxMedia');
  assertDocx(type&&!/macroEnabled|vba|oleObject|activeX/i.test(type),'docxActive');}
 for(const [path,root] of xml){if(!path.endsWith('.rels'))continue;assertDocx(root.namespaceURI===PACKAGE_REL&&root.localName==='Relationships');const source=relationshipSource(path);assertDocx(!source||files.has(source));const list:Relation[]=[];
  for(const e of children(root)){assertDocx(e.namespaceURI===PACKAGE_REL&&e.localName==='Relationship');const id=e.getAttribute('Id')??'',specified=e.getAttribute('Type')??'',type=desktop?standardRelation(specified):specified,raw=e.getAttribute('Target')??'',mode=e.getAttribute('TargetMode');
   assertDocx(id&&!list.some(r=>r.id===id)&&(mode===null||mode===''||mode==='Internal'||mode==='External'));const external=mode==='External';const short=type.replace(/^https?:\/\/schemas\.(?:openxmlformats\.org\/(?:officeDocument\/2006|package\/2006)|microsoft\.com\/office\/\d{4}\/\d{2})\/relationships\//,'');
   assertDocx(relationTypes.has(short)||desktop&&type==='http://schemas.microsoft.com/office/2007/relationships/stylesWithEffects'&&source==='word/document.xml'&&raw==='stylesWithEffects.xml','docxUnsupported');assertDocx(!external||short==='hyperlink','docxExternal');const target=external?raw:resolveTarget(source,raw);assertDocx(external||files.has(target));if(short==='image')assertDocx(type===REL+'/image'&&mediaPath.test(target)&&/^word\/(document|header\d+|footer\d+)\.xml$/.test(source),'docxMedia');if(short==='hyperlink')removed.add('links');list.push({id,type:short,target,external});
  }relations.set(source,list);
 }
 const roots=relations.get('')?.filter(r=>r.type==='officeDocument'&&!r.external);assertDocx(roots?.length===1);const main=roots[0]!.target;assertDocx(main==='word/document.xml'&&(overrides.get(main)===`${wordType}document.main+xml`||desktop&&overrides.get(main)===`${wordType}template.main+xml`));
 for(const [path,root] of xml){
  if(!path.startsWith('word/')||path.endsWith('.rels'))continue;
  if(all(root,'ins').length||all(root,'del').length||all(root,'moveFrom').length||all(root,'moveTo').length||all(root,'pPrChange').length||all(root,'rPrChange').length)throw new DocxError('docxRevision');
  if(all(root,'vanish').length||all(root,'webHidden').length)throw new DocxError('docxUnsupported');
  if(all(root,'object').length||all(root,'altChunk').length||all(root,'txbxContent').length)throw new DocxError('docxUnsupported');
  if(!/^word\/(document|header\d+|footer\d+)\.xml$/.test(path)&&['drawing','pict','sdt','fldSimple','fldChar','instrText'].some(n=>all(root,n).length))throw new DocxError('docxUnsupported');
  const walk=[root];while(walk.length){const e=walk.pop()!;if(e.namespaceURI===WORD&&(/Change$/.test(e.localName??'')||['trackRevisions','moveFromRangeStart','moveFromRangeEnd','moveToRangeStart','moveToRangeEnd'].includes(e.localName??'')))throw new DocxError('docxRevision');for(let i=0;i<e.attributes.length;i++){const a=e.attributes.item(i)!;if(a.namespaceURI===REL){assertDocx((relations.get(path)??[]).some(r=>r.id===a.value));}}walk.push(...children(e));}
 }
 return {desktop,xml,relations,main,media:new Map(),occurrences:0,jobs:[],removed:[...removed]};
}

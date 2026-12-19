import {SaxesParser} from 'saxes';
import {DOMParser,type Document,type Element} from '@xmldom/xmldom';
import {DOCX_LIMITS as L,assertDocx,DocxError,WORD} from './types';
export type XmlElement=Element;
export const children=(el:Element)=>Array.from(el.childNodes).filter((n):n is Element=>n.nodeType===1);
export const is=(el:Element,name:string)=>el.namespaceURI===WORD&&el.localName===name;
export const attr=(el:Element,name:string)=>el.getAttributeNS(WORD,name)??'';
export const all=(el:Element,name:string)=>Array.from(el.getElementsByTagNameNS(WORD,name));
export function parseXml(bytes:Uint8Array):Document {
 assertDocx(bytes.length<=L.part,'docxResources');let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new DocxError('docxInvalid');}
 assertDocx(!/<!DOCTYPE|<!ENTITY/i.test(text));
 const strict=new SaxesParser({xmlns:true});let count=0,depth=0;strict.on('doctype',()=>{throw new DocxError('docxInvalid');});strict.on('opentag',()=>{assertDocx(++count<=L.nodes&&++depth<=L.depth,'docxResources');});strict.on('closetag',()=>{depth--;});strict.write(text).close();let doc:Document;
 try{doc=new DOMParser({onError:()=>{throw new DocxError('docxInvalid');}}).parseFromString(text,'application/xml');}catch{throw new DocxError('docxInvalid');}
 assertDocx(doc.documentElement);let nodes=0;const stack:[Node|import('@xmldom/xmldom').Node,number][]=[[doc,0]];
 while(stack.length){const [n,depth]=stack.pop()!;assertDocx(++nodes<=L.nodes&&depth<=L.depth,'docxResources');assertDocx(n.nodeType!==10&&(n.nodeType!==7||n.nodeName==='xml'));if(n.nodeType===1)assertDocx((n as Element).attributes.length<=40,'docxResources');for(let c=n.firstChild;c;c=c.nextSibling)stack.push([c,depth+1]);}
 return doc;
}

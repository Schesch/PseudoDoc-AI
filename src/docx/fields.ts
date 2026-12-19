import {WORD,assertDocx} from './types';
import {all,attr,children,is,type XmlElement} from './xml';
export function fieldCode(s:string):'PAGE'|'NUMPAGES'{
 const match=/^\s*(PAGE|NUMPAGES)(?:\s+\\\*\s+(?:MERGEFORMAT|Arabic))?\s*$/i.exec(s);
 assertDocx(match,'docxField');return match[1]!.toUpperCase() as 'PAGE'|'NUMPAGES';
}
export function controlContent(e:XmlElement,desktop=false){
 const properties=children(e).filter(n=>is(n,'sdtPr')),content=children(e).filter(n=>is(n,'sdtContent'));
 assertDocx(content.length===1&&properties.length<=1&&children(e).every(n=>is(n,'sdtPr')||is(n,'sdtContent')||is(n,'sdtEndPr')),'docxField');
 if(properties[0])assertDocx(children(properties[0]).every(c=>c.namespaceURI===WORD&&['id','alias','tag','lock','docPartObj','temporary','rPr',...desktop?['text']:[]].includes(c.localName!)),'docxField');
 for(const meta of children(e).filter(c=>!is(c,'sdtContent')))assertDocx(!['t','drawing','pict','instrText','dataBinding','sdt'].some(tag=>all(meta,tag).length),'docxField');
 const body=content[0]!;
 assertDocx((desktop||all(body,'fldSimple').length+all(body,'instrText').length>0)&&!all(body,'sdt').length,'docxField');
 return children(body);
}
export function fieldMarker(e:XmlElement){
 const s=attr(e,'fldCharType');assertDocx(['begin','separate','end'].includes(s)&&!children(e).length,'docxField');return s;
}

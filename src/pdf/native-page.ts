import * as m from 'mupdf';

function only(obj:m.PDFObject,names:string[]){
 let ok=true;obj.forEach((_v,key)=>{if(!names.includes(String(key)))ok=false;});return ok;
}
const standardFont=/^(Helvetica|Courier)(-BoldOblique|-Bold|-Oblique)?$|^Times-(Roman|Bold|Italic|BoldItalic)$|^(Symbol|ZapfDingbats)$/;
export function safeMixedFontResources(res:m.PDFObject){
 if(!res.isDictionary()||res.isStream()||!only(res,['Font','ProcSet']))return false;
 const sets=res.get('ProcSet');let ok=true;
 if(!sets.isNull()){
  if(!sets.isArray())return false;
  sets.forEach(v=>{if(!v.isName()||!['PDF','Text','ImageB','ImageC','ImageI'].includes(v.asName()))ok=false;});
 }
 const fonts=res.get('Font');if(!fonts.isDictionary()||fonts.isStream())return false;
 fonts.forEach((font,id)=>{
  if(!/^(?:F|R|TT)\d{1,5}$/.test(String(id))||font.isStream()||!only(font,['Type','Subtype','BaseFont','Encoding','Name'])||
   font.get('Type').asName()!=='Font'||font.get('Subtype').asName()!=='Type1'||!standardFont.test(font.get('BaseFont').asName())||
   (!font.get('Name').isNull()&&font.get('Name').asName()!==id)||
   (!font.get('Encoding').isNull()&&!['WinAnsiEncoding','MacRomanEncoding','StandardEncoding'].includes(font.get('Encoding').asName())))ok=false;
 });return ok;
}
export function safeContentStreams(obj:m.PDFObject,output=false):boolean{
 if(obj.isArray())return !output&&obj.length>0&&Array.from({length:obj.length},(_,i)=>safeContentStreams(obj.get(i))).every(Boolean);
 if(!obj.isStream()||!only(obj,['Length','Filter'])||!obj.get('Length').isNumber())return false;
 const filter=obj.get('Filter');if(output)return filter.isNull();
 const supported=(f:m.PDFObject)=>f.isName()&&['FlateDecode','ASCII85Decode','ASCIIHexDecode','RunLengthDecode'].includes(f.asName());
 return filter.isNull()||(filter.isArray()?Array.from({length:filter.length},(_,i)=>supported(filter.get(i))).every(Boolean):supported(filter));
}

// Nur die neu geschriebenen Zeichenbefehle, geometrische Werte und bekannten Schriftattribute gelangen
// in die Zielseite. Keine Original-Streamdictionary und kein mit anderen Seiten geteilter Objektbaum.
export function insertNative(out:m.PDFDocument,clean:m.PDFDocument,index:number){
 const source=clean.findPage(index),res=source.getInheritable('Resources'),contents=source.get('Contents');
 if(!safeMixedFontResources(res)||!safeContentStreams(contents))throw Error('native-resources');
 const fonts:Record<string,m.PDFObject>={};
 try{
  res.get('Font').forEach((font,key)=>{
   const enc=font.get('Encoding');
   fonts[String(key)]=out.addObject({Type:'Font',Subtype:'Type1',BaseFont:font.get('BaseFont').asName(),...(!enc.isNull()?{Encoding:enc.asName()}:{})});
  });
  const chunks:Uint8Array[]=[];let size=0;
  for(const stream of contents.isArray()?Array.from({length:contents.length},(_,i)=>contents.get(i)):[contents]){
   const buf=stream.readStream();try{const b=new Uint8Array(buf.asUint8Array());size+=b.length+1;if(size>8_000_000)throw Error('native-resources');chunks.push(b);}finally{buf.destroy();}
  }
  const data=new Uint8Array(size);let pos=0;for(const b of chunks){data.set(b,pos);pos+=b.length;data[pos++]=10;}
  const media=source.getInheritable('MediaBox').asJS() as m.Rect,rotate=(source.getInheritable('Rotate').asNumber()||0) as m.Rotate;
  const target=out.addPage(media,rotate,{Font:fonts},data);
  try{const crop=source.getInheritable('CropBox').asJS();if(crop)target.put('CropBox',crop);out.insertPage(-1,target);}finally{target.destroy();}
 }finally{Object.values(fonts).forEach(f=>f.destroy());source.destroy();}
}

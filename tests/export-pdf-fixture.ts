import * as m from 'mupdf';
import {readFile} from 'node:fs/promises';

// Vier gestaltete Seiten mit zwei positionsverschiedenen Namensvorkommen.
export function stationery(){
 const doc=new m.PDFDocument(),face=new m.Font('Helvetica'),font=doc.addSimpleFont(face);
 try{
  for(let i=0;i<4;i++){
   const paint='0.94 0.96 0.98 rg 0 0 400 520 re f\n0.16 0.37 0.46 rg 0 475 400 45 re f\n0 0 0 rg ';
   const words=['Delivery note','Nora Testini','Archive copy','Nora Testini','Paperwork','Reference '+(i+1)];
   const instructions=words.map((w,j)=>'BT /F1 14 Tf 48 '+(440-j*50)+' Td ('+w+') Tj ET').join('\n');
   const page=doc.addPage([0,0,400,520],0,{Font:{F1:font}},paint+instructions);doc.insertPage(-1,page);page.destroy();
  }
  const b=doc.saveToBuffer('garbage=compact');try{return Buffer.from(b.asUint8Array());}finally{b.destroy();}
 }finally{font.destroy();face.destroy();doc.destroy();}
}
// Hier verhindert eine echte sichtbare Annotation die originalgetreue Übernahme.
// Die separat geprüfte Textfassung bleibt nutzbar.
export async function annotatedScan(){
 const doc=m.Document.openDocument(await readFile('fixtures/web/graphic-scan-blocked.pdf'),'application/pdf') as m.PDFDocument;
 try{
  const page=doc.loadPage(0);const annotation=page.createAnnotation('Square');annotation.setRect([45,320,70,342]);annotation.setColor([1,0,0]);annotation.update();annotation.destroy();page.destroy();
  const b=doc.saveToBuffer('garbage=compact');try{return Buffer.from(b.asUint8Array());}finally{b.destroy();}
 }finally{doc.destroy();}
}

export function layoutA4(){
 const doc=new m.PDFDocument(),face=new m.Font('Helvetica'),font=doc.addSimpleFont(face);
 try{
  const text=Array.from({length:34},(_,i)=>'BT /F1 12 Tf 45 '+(797-i*22)+' Td (Punkt '+(i+1)+'  ab'+i+'@example.invalid) Tj ET').join('\n');
  const page=doc.addPage([0,0,595,842],0,{Font:{F1:font}},text);doc.insertPage(-1,page);page.destroy();
  const bytes=doc.saveToBuffer('garbage=compact');try{return Buffer.from(bytes.asUint8Array());}finally{bytes.destroy();}
 }finally{font.destroy();face.destroy();doc.destroy();}
}

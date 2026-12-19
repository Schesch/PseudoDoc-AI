import {expect,it} from 'vitest';
import * as m from 'mupdf';
import {MuPdfEngine} from './mupdf-engine';
import {analysePageSupport} from './page-support';
it.each(['BT /F 0 Tf 25 150 Td (ZeroFont) Tj ET','BT /F 18 Tf 0 Tz 25 150 Td (ZeroScale) Tj ET','BT /F 18 Tf 0 0 0 0 25 150 Tm (ZeroMatrix) Tj ET','0 0 0 0 k BT /F 18 Tf 25 200 Td (Invisible) Tj ET','0 0 4 4 re W n BT /F 18 Tf 25 200 Td (Clipped) Tj ET','BT /F 18 Tf 25 800 Td (Outside) Tj ET','/Span <</PrivateName (ORIGINAL-CANARY)>> BDC BT /F 18 Tf 25 180 Td (Line) Tj ET EMC'])('vertraut verborgenem Text nicht als nativem Inhalt',extra=>{
 const pdf=new m.PDFDocument(),font=new m.Font('Helvetica'),ref=pdf.addSimpleFont(font),p=pdf.addPage([0,0,340,300],0,{Font:{F:ref}},'BT /F 18 Tf 25 240 Td (Visible.) Tj ET '+extra);
 pdf.insertPage(-1,p);const buffer=pdf.saveToBuffer('compress=yes'),read=new MuPdfEngine().open(buffer.asUint8Array());
 try{const support=analysePageSupport(read)[0]!;expect(support.raster).toBe(true);expect(support.analysable).toBe(false);}finally{read.destroy();buffer.destroy();p.destroy();ref.destroy();font.destroy();pdf.destroy();}
});

it('lässt Zusatzobjekte an der nativen Contents-Dictionary nicht in eine Mischseite gelangen',()=>{
 const pdf=new m.PDFDocument(),font=new m.Font('Helvetica'),ref=pdf.addSimpleFont(font),p=pdf.addPage([0,0,300,300],0,{Font:{F1:ref}},'BT /F1 14 Tf 25 180 Td (Line) Tj ET');
 pdf.insertPage(-1,p);pdf.findPage(0).get('Contents').put('Metadata',pdf.addStream('ORIGINAL-CANARY',{}));
 const saved=pdf.saveToBuffer('garbage=compact'),doc=new MuPdfEngine().open(saved.asUint8Array());
 try{expect(doc.safeMixedText!(0)).toBe(false);}finally{doc.destroy();saved.destroy();p.destroy();ref.destroy();font.destroy();pdf.destroy();}
});

it('baut auch reine Textseiten neu auf, ohne private Originalobjekte oder verwaiste Kopien',()=>{
 const pdf=new m.PDFDocument(),face=new m.Font('Helvetica'),font=pdf.addSimpleFont(face);
 const page=pdf.addPage([0,0,300,300],0,{Font:{F1:font}},'BT /F1 14 Tf 25 180 Td (Nora Testini) Tj 0 -28 Td (Visible copy) Tj ET');
 pdf.insertPage(-1,page);page.put('PrivateExample',pdf.newString('Nora Testini'));
 pdf.getTrailer().get('Root').put('UnknownCopy',pdf.addStream('Nora Testini',{}));
 const saved=pdf.saveToBuffer('garbage=compact'),doc=new MuPdfEngine().open(saved.asUint8Array());
 try{
  expect(analysePageSupport(doc)[0]!.raster).toBe(false);const needle='Nora Testini',start=doc.pageText(0).indexOf(needle);
  const bytes=doc.redactAndExport([needle],[],{rasters:new Map(),blackBoxes:true,ranges:[{page:0,start,end:start+needle.length,text:needle,replacement:null}]}).bytes;
  const out=m.Document.openDocument(bytes,'application/pdf') as m.PDFDocument;
  try{expect(out.findPage(0).get('PrivateExample').isNull()).toBe(true);expect(out.getTrailer().get('Root').get('UnknownCopy').isNull()).toBe(true);
   expect(new TextDecoder().decode(bytes)).not.toContain('Nora Testini');
  }finally{out.destroy();}
 }finally{doc.destroy();saved.destroy();page.destroy();font.destroy();face.destroy();pdf.destroy();}
});

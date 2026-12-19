import * as m from 'mupdf';
import {readFile} from 'node:fs/promises';
/** Testdokument nur im RAM: digitale Grafik, lesbarer Scan und widersprüchliche Textschicht. */
export async function mixedExtractFixture(){
 const doc=new m.PDFDocument(),face=new m.Font('Helvetica'),font=doc.addSimpleFont(face);
 const add=(contents:string)=>{const page=doc.addPage([0,0,595,842],0,{Font:{F1:font}},contents);doc.insertPage(-1,page);page.destroy();};
 const text='BT /F1 18 Tf 55 710 Td (Technical report for external review.) Tj ET';
 add(text+'\n0.2 0.3 0.2 rg 80 200 100 40 re f');
 const scan=m.Document.openDocument(await readFile('fixtures/web/graphic-scan-blocked.pdf'),'application/pdf') as m.PDFDocument;
 doc.graftPage(-1,scan,0);
 add(text+'\nBT 3 Tr /F1 14 Tf 55 680 Td (HIDDEN-CANARY-123) Tj ET');
 const buffer=doc.saveToBuffer('garbage=compact'),result=Buffer.from(buffer.asUint8Array());
 buffer.destroy();scan.destroy();font.destroy();face.destroy();doc.destroy();return result;
}

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import * as mupdf from 'mupdf';
import {MuPdfEngine} from './mupdf-engine';
import {extractPdf} from './pdfjs-verify';
import {hasActiveContent} from './scrub';
import {checkPdf,checkSelection,checkPageResources} from './intake';
const file=(name:string)=>new Uint8Array(readFileSync(`fixtures/web/${name}.pdf`));
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
describe('Neue reproduzierbare Sicherheits-Fixtures',()=>{
 it.each(['de','it','en'])('entfernt einen Namen in %s, erhaelt das identische zweite Vorkommen',async lang=>{
  const input=file(`text-${lang}`),before=hash(input),doc=new MuPdfEngine().open(input),text=doc.pageText(0),needle='Nora Testini',start=text.indexOf(needle);
  const options={blackBoxes:true,ranges:[{page:0,start,end:start+needle.length,text:needle,replacement:null}]};
  const one=doc.redactAndExport([],[],options),two=doc.redactAndExport([],[],options);
  const extracted=await extractPdf(one.bytes);expect(extracted.text.split(needle).length-1).toBe(1);expect(extracted.text).toContain('nora.testini@example.org');expect(hash(input)).toBe(before);expect(doc.pageText(0)).toBe(text);expect(hash(one.bytes)).toBe(hash(two.bytes));doc.destroy();
 });
 it('entfernt Text unter manuellem Rechteck auf rotierter Seite',async()=>{
  const doc=new MuPdfEngine().open(file('rotated'));const boxes=doc.findBoxes(0,'Nora Testini');expect(boxes).toHaveLength(2);
  const {bytes}=doc.redactAndExport([],boxes.map(box=>({page:0,box})),{blackBoxes:true});doc.destroy();const output=await extractPdf(bytes);expect(output.text).not.toContain('Nora Testini');expect(output.text).toContain('professional review');
 });
 it('weist ueberdeckten Text nach; echte Entfernung entfernt ihn',async()=>{
  const fake=file('fake-overlay');expect((await extractPdf(fake)).text).toContain('Nora Testini');const doc=new MuPdfEngine().open(fake);const {bytes}=doc.redactAndExport(['Nora Testini'],[],{blackBoxes:true});doc.destroy();expect((await extractPdf(bytes)).text).not.toContain('Nora Testini');
 });
 it('bereinigt versteckte Oberflaechen und aktive Inhalte',async()=>{
  const input=file('hidden-surfaces');expect(hasActiveContent(input)).toBe(true);const doc=new MuPdfEngine().open(input);const {bytes}=doc.redactAndExport([]);doc.destroy();expect(hasActiveContent(bytes)).toBe(false);expect(Buffer.from(bytes).toString('latin1')).not.toContain('HIDDEN-');const result=await extractPdf(bytes);expect(result.metadata).not.toContain('HIDDEN-');expect(result.text).toContain('Nora Testini');
 });
 it('entfernt Bildpixel und Vektoren statt sie nur zu ueberdecken',()=>{
  for(const name of ['scan-de','rotated']){const doc=new MuPdfEngine().open(file(name));const size=doc.pageSize(0);const {bytes}=doc.redactAndExport([],[{page:0,box:{x0:0,y0:0,x1:size.width,y1:size.height}}],{blackBoxes:false});doc.destroy();
   const pdf=mupdf.Document.openDocument(bytes,'application/pdf'),page=pdf.loadPage(0),pix=page.toPixmap(mupdf.Matrix.scale(.5,.5),mupdf.ColorSpace.DeviceRGB,false);
   expect([...pix.getPixels()].some(v=>v<250)).toBe(false);pix.destroy();page.destroy();pdf.destroy();
  }
 });
 it('lehnt Verschluesselung und unlesbare Dateien vor der Analyse ab',()=>{expect(()=>checkPdf(file('encrypted'))).toThrow();expect(()=>checkPdf(new TextEncoder().encode('not a PDF'))).toThrow();});
 it('sperrt Signaturfelder ohne Widget und mehr als 100 Seiten',()=>{expect(()=>checkPdf(file('signature-field'))).toThrow('signed');expect(()=>checkPdf(file('too-many-pages'))).toThrow('resources');});
 it('trennt 100-MB-Annahme von Seiten-/Rasterlimit',()=>{
  expect(()=>checkSelection([{name:'synthetic.pdf',size:100_000_001} as File])).toThrow();expect(()=>checkSelection([{name:'synthetic.pdf',size:100_000_000} as File])).not.toThrow();
  const doc=new MuPdfEngine().open(file('thirty-pages'));expect(()=>checkPageResources(doc)).not.toThrow();doc.destroy();
  expect(()=>checkPageResources({pageCount:()=>101} as never)).toThrow();expect(()=>checkPageResources({pageCount:()=>1,pageSize:()=>({width:5000,height:5000})} as never)).toThrow();
 });
});

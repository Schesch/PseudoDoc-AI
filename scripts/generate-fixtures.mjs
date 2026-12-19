import * as m from 'mupdf';
import {mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const dir='fixtures/web';await mkdir(dir,{recursive:true});
const cases={
 de:['PROJEKTVEREINBARUNG - ERFUNDENES BEISPIEL','Nora Testini arbeitet fuer die Beispielwerk GmbH.','Kontakt: nora.testini@example.org','Fuer Rueckfragen: Emil Musterberg in Musterstadt.','Die Unterlagen werden zur fachlichen Pruefung weitergegeben.','Verantwortlich: Nora Testini'],
 it:['ACCORDO DI PROGETTO - ESEMPIO INVENTATO','Nora Testini lavora per Esempio Officina Srl.','Contatto: nora.testini@example.org','Referente: Emilio Campofinto a Citta Esempio.','I documenti sono preparati per una verifica professionale.','Responsabile: Nora Testini'],
 en:['PROJECT AGREEMENT - FICTIONAL EXAMPLE','Nora Testini works for Example Workshop Ltd.','Contact: nora.testini@example.org','For questions: Emily Sampleton in Exampleton.','The documents are prepared for professional review.','Responsible: Nora Testini']};
const esc=s=>s.replaceAll('\\','\\\\').replaceAll('(','\\(').replaceAll(')','\\)');
function addText(doc,lines,rotate=0,extra=''){
 const f=new m.Font('Helvetica');const font=doc.addSimpleFont(f);f.destroy();
 const content=lines.map((s,i)=>`BT /F1 ${i===0?15:12} Tf 50 ${780-i*38} Td (${esc(s)}) Tj ET`).join('\n')+extra;
 const page=doc.addPage([0,0,595,842],rotate,{Font:{F1:font}},content);doc.insertPage(-1,page);page.destroy();font.destroy();
}
function scanned(doc,lines,{mixed=false,noise=false,large=false}={}){
 const source=new m.PDFDocument();addText(source,lines,0,noise?'\n0.2 0.4 0.1 rg 60 340 210 65 re f':'');const p=source.loadPage(0),scale=large?4.7:2;
 const pix=p.toPixmap(m.Matrix.scale(scale,scale),m.ColorSpace.DeviceRGB,false);let image;
 if(large){const raw=new Uint8Array(pix.getPixels());image=doc.addRawStream(raw,{Type:'XObject',Subtype:'Image',Width:pix.getWidth(),Height:pix.getHeight(),ColorSpace:'DeviceRGB',BitsPerComponent:8});}
 else{const im=new m.Image(pix.asPNG());image=doc.addImage(im);im.destroy();}
 let resources={XObject:{Im0:image}},content='q 595 0 0 842 0 0 cm /Im0 Do Q';
 if(mixed){const f=new m.Font('Helvetica');resources.Font={F1:doc.addSimpleFont(f)};content+='\nBT /F1 12 Tf 50 50 Td (Printed copy for review) Tj ET';f.destroy();}
 const page=doc.addPage([0,0,595,842],0,resources,content);doc.insertPage(-1,page);page.destroy();image.destroy();pix.destroy();p.destroy();source.destroy();
}
const manifest=[];
async function save(name,doc,description){const buf=doc.saveToBuffer('garbage=compact');const bytes=new Uint8Array(buf.asUint8Array());await writeFile(`${dir}/${name}.pdf`,bytes);manifest.push({file:`${name}.pdf`,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),description});buf.destroy();doc.destroy();}
for(const [lang,lines]of Object.entries(cases)){const doc=new m.PDFDocument();addText(doc,lines);await save(`text-${lang}`,doc,`Erfundene ${lang.toUpperCase()}-Textseite, zwei gleiche Namen`);const scan=new m.PDFDocument();scanned(scan,lines);await save(`scan-${lang}`,scan,`Gedruckte ${lang.toUpperCase()}-Rasterseite ohne Textschicht`);}
const multi=new m.PDFDocument();for(let i=0;i<30;i++)addText(multi,[...cases.de,`Vorgang ${i+1}: Team Bereich ${i+1}, interne Notiz.`]);await save('thirty-pages',multi,'30 unterschiedliche synthetische Textseiten');
const scan3=new m.PDFDocument();for(const l of Object.values(cases))scanned(scan3,l);await save('scan-three-languages',scan3,'3 Rasterseiten DE/IT/EN');
const mix=new m.PDFDocument();addText(mix,cases.en);scanned(mix,cases.en,{mixed:true});await save('mixed',mix,'Textseite plus Rasterseite mit separatem digitalem Text');
const unsupported=new m.PDFDocument();scanned(unsupported,cases.de,{noise:true});await save('graphic-scan-blocked',unsupported,'Konservative Sperre: nicht erkannte gefuellte Grafik');
const rotated=new m.PDFDocument();addText(rotated,cases.en,90,'\n0.2 0.6 0.3 rg 80 300 200 40 re f');await save('rotated',rotated,'Rotierte Seite mit Vektorbereich');
const fake=new m.PDFDocument();addText(fake,cases.en,0,'\n0 0 0 rg 48 737 340 20 re f');await save('fake-overlay',fake,'Nur grafische Abdeckung mit noch vorhandenem Namen');
const encrypted=new m.PDFDocument();addText(encrypted,cases.en);const eb=encrypted.saveToBuffer({encrypt:'aes-256','user-password':'synthetic-test','owner-password':'synthetic-owner'});await writeFile(`${dir}/encrypted.pdf`,eb.asUint8Array());eb.destroy();encrypted.destroy();
const hidden=new m.PDFDocument();addText(hidden,cases.en);
const root=hidden.getTrailer().get('Root');hidden.setMetaData('info:Title','HIDDEN-INFO-TEST');
root.put('Metadata',hidden.addStream('<x:xmpmeta>HIDDEN-XMP-TEST</x:xmpmeta>',{Type:'Metadata',Subtype:'XML'}));
root.put('OpenAction',hidden.addObject({S:'JavaScript',JS:hidden.newString('HIDDEN-ACTION-TEST')}));
const embedded=hidden.addEmbeddedFile('synthetic.txt','text/plain','HIDDEN-FILE-TEST',new Date(0),new Date(0));hidden.insertEmbeddedFile('synthetic.txt',embedded);
const hp=hidden.loadPage(0),note=hp.createAnnotation('Text');note.setRect([40,40,80,80]);note.setContents('HIDDEN-NOTE-TEST');note.update();note.destroy();hp.destroy();
const widget=hidden.addObject({Type:'Annot',Subtype:'Widget',FT:'Tx',T:hidden.newString('HIDDEN-FIELD-TEST'),V:hidden.newString('HIDDEN-VALUE-TEST'),Rect:[40,200,250,220]});root.put('AcroForm',{Fields:[widget]});
const annots=hidden.findPage(0).get('Annots');annots.push(widget);
await save('hidden-surfaces',hidden,'Metadaten, XMP, Anhang, Notiz, Formular und JavaScript mit synthetischen Markern');
const signed=new m.PDFDocument();addText(signed,cases.en);signed.getTrailer().get('Root').put('AcroForm',{Fields:[signed.addObject({FT:'Sig',T:signed.newString('SYNTHETIC-SIGNATURE-FIELD')})]});await save('signature-field',signed,'Synthetisches Signaturfeld ohne Seitenwidget, keine echte Signatur');
const crowded=new m.PDFDocument();for(let i=0;i<101;i++)addText(crowded,['FICTIONAL PAGE '+i]);await save('too-many-pages',crowded,'101 Seiten, sichtbare Ressourcensperre');
for(const variant of ['letterhead','table','small-print']){
 const d=new m.PDFDocument();const extra=variant==='letterhead'?'0.15 0.4 0.25 rg 45 795 28 28 re f':variant==='table'?'0 0 0 RG 50 330 m 540 330 l 540 500 l 50 500 l h S 50 385 m 540 385 l S 250 330 m 250 500 l S':'BT /F1 5 Tf 50 300 Td (Fictional small print: Nora Testini, sample note only.) Tj ET';
 addText(d,cases.en,0,'\n'+extra);const p=d.loadPage(0),pix=p.toPixmap(m.Matrix.scale(2,2),m.ColorSpace.DeviceRGB,false),scan=new m.PDFDocument(),im=new m.Image(pix.asPNG()),image=scan.addImage(im),pg=scan.addPage([0,0,595,842],0,{XObject:{Im0:image}},'q 595 0 0 842 0 0 cm /Im0 Do Q');scan.insertPage(-1,pg);pg.destroy();image.destroy();im.destroy();pix.destroy();p.destroy();d.destroy();await save('scan-'+variant,scan,'Gedruckter Scan mit '+variant+'; Status wird gemessen, nicht vorausgesetzt');
}
if(process.argv.includes('--large')){const doc=new m.PDFDocument();for(let i=0;i<3;i++)scanned(doc,[...cases.en,`Uncompressed high-resolution scan ${i+1}`],{large:true});await save('large-scans',doc,'3 echte unkomprimierte RGB-Scans, keine Paddingbytes');}
await writeFile(`${dir}/manifest.json`,JSON.stringify({synthetic:true,generator:'scripts/generate-fixtures.mjs',cases:manifest},null,2)+'\n');console.log(manifest.map(x=>`${x.file}: ${x.bytes}`).join('\n'));

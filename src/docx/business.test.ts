import {readFile} from 'node:fs/promises';
import JSZip from 'jszip';
import {describe,expect,it} from 'vitest';
import {textSegments} from './types';
import {detectAll} from '../detect/pipeline';
import {readWordZip} from './zip';
import {decodeMedia} from './media';
import {readDocx} from './read';
import {writeDocx} from './write';
import {verifyDocx} from '../export/verify-docx';
import {type GraphicChoices} from '../graphics/review';
import {type WordImage,type WordDocument} from './types';
import {wordFixture} from '../../tests/docx-fixture';

const signal=new AbortController().signal;
describe('ZIP-Methode und Word-Felder',()=>{
 it('akzeptiert Deflate 0x6, trennt Verschlüsselung, Methode und Headerfehler',async()=>{
  const original=new Uint8Array(await readFile('fixtures/business/letter.docx'));
  const get=(bytes:Uint8Array)=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const cd=get(original).getUint32(original.length-6,true);
  expect(get(original).getUint16(cd+8,true)).toBe(6);expect((await readWordZip(original,signal)).has('word/header1.xml')).toBe(true);
  for(const [flags,method,code] of [[7,8,'docxEncrypted'],[6,0,'docxCompression'],[0,13,'docxCompression']] as const){
   const bad=original.slice(),d=get(bad);d.setUint16(cd+8,flags,true);d.setUint16(cd+10,method,true);await expect(readWordZip(bad,signal)).rejects.toThrow(code);
  }
  const mismatch=original.slice();get(mismatch).setUint16(6,0,true);await expect(readWordZip(mismatch,signal)).rejects.toThrow('docxInvalid');
 });
 it('blockiert übergroße PNG vor einer Bitmap-Allokation',async()=>{
  const zip=await JSZip.loadAsync(await readFile('fixtures/business/letter.docx')),png=await zip.file('word/media/logo.png')!.async('uint8array');
  new DataView(png.buffer,png.byteOffset).setUint32(16,90000);await expect(decodeMedia(png,'image/png')).rejects.toThrow();
 });
 it('lässt keine Dateizugriffsfelder hinter einem Seitenzahl-Steuerelement zu',async()=>{
  const zip=await JSZip.loadAsync(await wordFixture());zip.file('word/footer1.xml',(await zip.file('word/footer1.xml')!.async('string')).replace(/<w:p>.*<\/w:p>/,'<w:sdt><w:sdtContent><w:p><w:fldSimple w:instr="INCLUDETEXT file"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:sdtContent></w:sdt>'));
  await expect(readDocx(await zip.generateAsync({type:'uint8array'}),signal)).rejects.toThrow('docxField');
 });
});
const pic=(id:string):WordImage=>({id,width:3,height:1,rgba:Uint8Array.from([80,12,2,255,7,70,30,255,10,20,160,255]),cx:560000,cy:220000,distance:[0,0,0,0]});
const originals=[pic('image1'),pic('image2')];
const doc:WordDocument={sections:[{kind:'body',id:'word/document.xml',text:'\ufffc\ufffc',blocks:[{id:'p',text:'\ufffc\ufffc',offset:0,runs:originals.map(image=>({text:'\ufffc',image})),heading:false,list:false}],flow:[{kind:'paragraph',block:0}]}],removed:[]};
const choices:GraphicChoices={image1:{mode:'keep',boxes:[]},image2:{mode:'partial',boxes:[{x0:1,y0:0,x1:2,y1:1}]}};
describe('Unabhängige Bildzuordnung und Endbytes',()=>{
 it('blockiert ohne Entscheidung und prüft jeden beibehaltenen bzw. entfernten Pixel',async()=>{
  await expect(writeDocx(doc,[],signal,{})).rejects.toThrow();const out=await writeDocx(doc,[],signal,choices);await verifyDocx(out,doc,[],signal,choices);
  await expect(verifyDocx(out,doc,[],signal,{...choices,image2:{mode:'keep',boxes:[]}})).rejects.toThrow();
 });
 it.each(['extra','pixels','target','occurrence','geometry','external'])('weist manipulierte Ausgabe ab: %s',async(mode)=>{
  const zip=await JSZip.loadAsync(await writeDocx(doc,[],signal,choices));
  const original=await zip.file('word/media/image1.png')!.async('uint8array');
  if(mode==='extra')zip.file('word/media/original.png',original,{createFolders:false});
  if(mode==='pixels')zip.file('word/media/image2.png',original,{createFolders:false});
  if(mode==='target'||mode==='external'){const path='word/_rels/document.xml.rels',xml=await zip.file(path)!.async('string');zip.file(path,xml.replace('Target="media/image1.png"',mode==='target'?'Target="media/image2.png"':'TargetMode="External" Target="https://example.invalid/hidden"'),{createFolders:false});}
  if(mode==='occurrence'||mode==='geometry'){const path='word/document.xml',xml=await zip.file(path)!.async('string');zip.file(path,mode==='occurrence'?xml.replace('r:embed="image1"','r:embed="image2"'):xml.replace('cx="560000"','cx="660000"'),{createFolders:false});}
  await expect(verifyDocx(await zip.generateAsync({type:'uint8array'}),doc,[],signal,choices)).rejects.toThrow('docxVerify');
 });
});

it('behält beide Teile einer erkannten Kennung über einen Seitenumbruch prüfbar',async()=>{
 const value=await readDocx(await wordFixture({body:'<w:p><w:r><w:t>IBAN DE00 0000 0000</w:t><w:br w:type="page"/><w:t>0000 0000 0000 00.</w:t></w:r></w:p><w:p><w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="1"/></w:r></w:p>'}),signal);
 const block=value.sections[0]!.blocks[0]!,spans=await detectAll(block.text);
 const hit=spans.find(span=>span.text.includes('\f'));expect(hit).toBeDefined();
 expect(textSegments(block,hit!.start,hit!.end).map(s=>s.text)).toEqual(['DE00 0000 0000','0000 0000 0000 00']);
});
it.each(['required','fallback','shapePath','filter'])('sperrt eine mehrdeutige Bildalternative: %s',async(mode)=>{
 const {parseXml,all}=await import('./xml'),{picture}=await import('./pictures');
 const z=await JSZip.loadAsync(await readFile('fixtures/business/letter.docx'));
 let xml=await z.file('word/header1.xml')!.async('string');
 if(mode==='required')xml=xml.replace('Requires="wp"','xmlns:q="urn:unsupported" Requires="q"');
 if(mode==='fallback')xml=xml.replace('v:imagedata r:id="logo"','v:imagedata r:id="stamp"');
 if(mode==='shapePath')xml=xml.replace('<v:shape ','<v:shape path="m0,0 l50,0,0,50 x e" ');
 if(mode==='filter')xml=xml.replace('<v:imagedata ','<v:imagedata grayscale="1" ');
 const node=parseXml(new TextEncoder().encode(xml)).getElementsByTagNameNS('http://schemas.openxmlformats.org/markup-compatibility/2006','AlternateContent').item(0)!;
 const pkg={relations:new Map([['word/header1.xml',[{id:'logo',target:'logo.png',type:'image'},{id:'stamp',target:'stamp.png',type:'image'}]]]),media:new Map()} as unknown as import('./package').WordPackage;
 expect(()=>picture(node,pkg,'word/header1.xml')).toThrow('docxGeometry');
});

it('kanonisiert unsichtbare RGB-Pixel und weist manipulierte Null-Alpha-Daten ab',async()=>{
 const {encodePixels}=await import('./media'),{pngRows,imageWorkspace}=await import('./png-rows');
 const {checkImagePixels}=await import('../export/verify-word-image');
 const rgba=new Uint8Array(32);rgba.set([70,20,99,1],0);rgba.set([230,20,99,1],8);
 const clean=pngRows(encodePixels({width:4,height:2,rgba}),{width:2,height:1,crop:{x:0,y:0,width:4,height:2}},imageWorkspace);
 expect(Array.from(clean.rgba)).toEqual(Array(8).fill(0));
 const original={...clean,id:'image1'} as import('./types').WordImage;
 checkImagePixels(encodePixels(clean),original,{mode:'keep',boxes:[]});
 const hidden={...clean,rgba:Uint8Array.of(70,20,99,0,230,20,99,0)};
 expect(()=>checkImagePixels(encodePixels(hidden),original,{mode:'keep',boxes:[]})).toThrow();
});

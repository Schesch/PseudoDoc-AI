import {expect,it} from 'vitest';
import JSZip from 'jszip';
import {wordFixture} from '../../tests/docx-fixture';
import {readDocx} from './read';
import {writeDocx} from './write';
import {verifyDocx} from '../export/verify-docx';
import {decodeMedia,encodePixels} from './media';
import {zlibSync} from 'fflate';
import {inspectPng} from './png-header';
import {crc32} from './zip';
import {checkImagePixels} from '../export/verify-word-image';
import type {WordImage} from './types';

const signal=new AbortController().signal;
it('43 Aufzählungspunkte sowie Start 3, Neustart 1 und Fortsetzung 4 im wieder geöffneten Dokument',async()=>{
 const para=(id:number,text:string)=>`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
 const body=[para(1,'Kieselstein'),para(2,'Prüfung'),para(1,'Fortsetzung'),...Array.from({length:43},(_,i)=>para(i<20?3:4,'Fiktiver Stichpunkt '+i))].join('')+'<w:p><w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="1"/></w:r></w:p>';
 const z=await JSZip.loadAsync(await wordFixture({body}));
 const num=await z.file('word/numbering.xml')!.async('string');
 const abstract=num.match(/<w:abstractNum [\s\S]*?<\/w:abstractNum>/)![0];
 const instance=(id:number,aid:number,start:number)=>`<w:num w:numId="${id}"><w:abstractNumId w:val="${aid}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`;
 z.file('word/numbering.xml',num.replace(/<w:num w:numId="1">.*?<\/w:num>/,abstract.replace('w:abstractNumId="0"','w:abstractNumId="2"').replace('decimal','bullet').replace('%1.','•')+[instance(1,0,3),instance(2,0,1),instance(3,2,1),instance(4,2,1)].join('')));
 const doc=await readDocx(await z.generateAsync({type:'uint8array'}),signal);
 const marks=[{section:0,start:3,end:3+"Kieselstein".length,text:'Kieselstein'}];const bytes=await writeDocx(doc,marks,signal);
 await verifyDocx(bytes,doc,marks,signal);const saved=await readDocx(bytes,signal);
 expect(saved.sections[0]!.blocks.slice(0,3).map(b=>b.text)).toEqual(['3. ████','1. Prüfung','4. Fortsetzung']);
 expect(saved.sections[0]!.blocks.filter(b=>b.text.startsWith('• '))).toHaveLength(43);
 const edit=await JSZip.loadAsync(bytes);edit.file('word/numbering.xml',(await edit.file('word/numbering.xml')!.async('string')).replace('w:start w:val="3"','w:start w:val="1"'),{createFolders:false});
 await expect(verifyDocx(await edit.generateAsync({type:'uint8array',compression:'STORE'}),doc,marks,signal)).rejects.toThrow();
});
it('A4-Quellbild zeilenweise, getrennte Entscheidungen für zwei Verwendungen, falsche Dimensionen und knapper Speicher',async()=>{
 const w=2482,h=3508,rgba=new Uint8Array(w*h*4);for(let i=0;i<rgba.length;i+=4){rgba[i]=80;rgba[i+1]=140;rgba[i+2]=180;rgba[i+3]=255;}
 const png=encodePixels({width:w,height:h,rgba}),job={width:248,height:350,crop:{x:0,y:0,width:w,height:h}};
 const pixels=await decodeMedia(png,'image/png',job);
 const one:WordImage={...pixels,id:'image1',cx:7560000,cy:10692267,distance:[0,0,0,0]},two={...one,id:'image2'};
 checkImagePixels(encodePixels(one),one,{mode:'keep',boxes:[]});
 const black=two.rgba.slice();for(let y=0;y<20;y++)for(let x=0;x<9;x++)black.set([0,0,0,255],4*(two.width*y+x));
 const choice={mode:'partial' as const,boxes:[{x0:0,y0:0,x1:9,y1:20}]};
 checkImagePixels(encodePixels({...two,rgba:black}),two,choice);
 expect(()=>checkImagePixels(encodePixels(one),two,choice)).toThrow();
 await expect(decodeMedia(png,'image/png',job,4096)).rejects.toThrow('docxImageMemory');
 const bad=png.slice(),view=new DataView(bad.buffer);view.setUint32(20,h+1);view.setUint32(29,crc32(bad.subarray(12,29)));
 await expect(decodeMedia(bad,'image/png',job)).rejects.toThrow('docxMedia');
},30000);

it('prüft PNG-Struktur auch für Browserdecoder und trennt farbverwaltete von einfachen RGB-Daten',async()=>{
 const plain=encodePixels({width:1,height:1,rgba:Uint8Array.of(20,60,84,255)});
 function part(name:string,data:Uint8Array){
  const chunk=new Uint8Array(12+data.length),view=new DataView(chunk.buffer);
  view.setUint32(0,data.length);chunk.set(new TextEncoder().encode(name),4);chunk.set(data,8);
  view.setUint32(chunk.length-4,crc32(chunk.subarray(4,-4)));return chunk;
 }
 const insert=(chunk:Uint8Array)=>Uint8Array.from([...plain.subarray(0,33),...chunk,...plain.subarray(33)]);
 const info=(bytes:Uint8Array)=>inspectPng(bytes,()=>{});
 const invalid=plain.slice();invalid[26]=1;new DataView(invalid.buffer).setUint32(29,crc32(invalid.subarray(12,29)));
 await expect(decodeMedia(invalid,'image/png')).rejects.toThrow('docxMedia');
 expect(()=>info(insert(plain.subarray(8,33)))).toThrow('docxMedia');
 expect(()=>info(insert(part('XYZZ',new Uint8Array())))).toThrow('docxMedia');
 expect(info(plain).stream).toBe(true);
 expect(info(insert(part('gAMA',Uint8Array.of(0,1,134,160)))).stream).toBe(false);
 const profile=new Uint8Array(164),view=new DataView(profile.buffer);view.setUint32(0,164);
 const ascii=new TextEncoder();profile[8]=4;profile.set(ascii.encode('RGB XYZ '),16);
 profile.set(ascii.encode('acsp'),36);view.setUint32(128,1);profile.set(ascii.encode('wtpt'),132);
 view.setUint32(136,144);view.setUint32(140,20);profile.set(ascii.encode('XYZ '),144);
 const profileChunk=()=>part('iCCP',Uint8Array.from([80,0,0,...zlibSync(profile)]));
 expect(info(insert(profileChunk()))).toMatchObject({stream:false,profile:164});
 view.setUint32(136,152);expect(()=>info(insert(profileChunk()))).toThrow('docxMedia');
 view.setUint32(0,4_000_001);expect(()=>info(insert(profileChunk()))).toThrow('docxMedia');
});

it('prüft auch leere und doppelte Run-Eigenschaften auf versteckte Inhalte',async()=>{
 const doc=await readDocx(await wordFixture(),signal),marks=[{section:0,start:0,end:12,text:'Nora Bellini'}];
 const bytes=await writeDocx(doc,marks,signal),zip=await JSZip.loadAsync(bytes),path='word/document.xml';
 const xml=await zip.file(path)!.async('string');
 const repack=async(changed:string)=>{zip.file(path,changed,{createFolders:false});return zip.generateAsync({type:'uint8array',compression:'STORE'});};
 await verifyDocx(await repack(xml),doc,marks,signal);
 const hidden='<w:rPr><w:rFonts w:ascii="Nora Bellini"/></w:rPr>';
 for(const extra of [hidden,hidden+'<w:t xml:space="preserve"></w:t>','<w:rPr/>'+hidden+'<w:t xml:space="preserve"></w:t>']){
  await expect(verifyDocx(await repack(xml.replace('</w:p>','<w:r>'+extra+'</w:r></w:p>')),doc,marks,signal)).rejects.toThrow();
 }
 await expect(verifyDocx(await repack(xml.replace('<w:document ','<w:document xmlns:SECRET_NORA="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ')),doc,marks,signal)).rejects.toThrow();
 const marked=xml.replace('<w:b/></w:rPr>','<w:b/></w:rPr>'+hidden);
 await expect(verifyDocx(await repack(marked),doc,marks,signal)).rejects.toThrow();
});
it('erhält vererbte Listenvorlagen, direkten Vorrang und ausdrückliches numId=0',async()=>{
 const para=(name:string,num='')=>`<w:p><w:pPr><w:pStyle w:val="Guide"/>${num}</w:pPr><w:r><w:t>${name}</w:t></w:r></w:p>`;
 const stop='<w:numPr><w:numId w:val="0"/></w:numPr>';
 const z=await JSZip.loadAsync(await wordFixture({body:para('Erste')+para('Einschub',stop)+para('Zweite')+'<w:p><w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="1"/></w:r></w:p>'}));
 const styles='<w:style w:type="paragraph" w:styleId="Series"><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Guide"><w:basedOn w:val="Series"/></w:style>';
 z.file('word/styles.xml','<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+styles+'</w:styles>',{createFolders:false});
 const types=await z.file('[Content_Types].xml')!.async('string');if(!types.includes('word/styles.xml'))z.file('[Content_Types].xml',types.replace('</Types>','<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),{createFolders:false});
 const doc=await readDocx(await z.generateAsync({type:'uint8array'}),signal),out=await writeDocx(doc,[],signal);
 await verifyDocx(out,doc,[],signal);expect((await readDocx(out,signal)).sections[0]!.blocks.slice(0,3).map(b=>b.text)).toEqual(['1. Erste','Einschub','2. Zweite']);
});
it('übernimmt äquivalente Kopfstreifen und sperrt abweichende VML-Ausrichtung oder Umfluss',async()=>{
 const {picture}=await import('./pictures'),{parseXml}=await import('./xml');
 const base=`<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w10="urn:schemas-microsoft-com:office:word"><mc:Choice Requires="wps"><w:drawing><wp:anchor relativeHeight="5"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="1270000" cy="127000"/><wp:wrapNone/><wp:docPr/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1270000" cy="127000"/></a:xfrm><a:prstGeom prst="rect"/><a:solidFill><a:srgbClr val="346282"/></a:solidFill><a:ln><a:noFill/></a:ln></wps:spPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:rect fillcolor="#346282" stroked="f" style="position:absolute;margin-left:0pt;margin-top:0pt;width:100pt;height:10pt;z-index:5;mso-position-horizontal:absolute;mso-position-horizontal-relative:margin;mso-position-vertical:absolute;mso-position-vertical-relative:text"><w10:wrap anchorx="margin"/></v:rect></w:pict></mc:Fallback></mc:AlternateContent>`;
 const read=(xml:string)=>picture(parseXml(new TextEncoder().encode(xml)).documentElement!,{occurrences:0} as import('./package').WordPackage,'word/header1.xml');
 expect([...read(base).rgba]).toEqual([52,98,130,255]);
 for(const xml of [base.replace('horizontal:absolute','horizontal:right'),base.replace('anchorx="margin"','type="square" anchorx="page"'),base.replace('vertical:absolute','vertical:center')])expect(()=>read(xml)).toThrow('docxGeometry');
});

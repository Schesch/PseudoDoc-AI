import {it,expect,vi,afterEach} from 'vitest';
import JSZip from 'jszip';
import {wordFixture} from '../../tests/docx-fixture';
import {readDocx} from './read';
import {readWordZip} from './zip';
import {writeDocx,validateMarks} from './write';
import * as checker from '../export/verify-docx';
import {WordSession} from './session';
import {DOCX_LIMITS} from './types';
import {checkDocumentSelection} from './intake';
const signal=()=>new AbortController().signal;
async function change(bytes:Uint8Array,path:string,edit:(text:string)=>string){const z=await JSZip.loadAsync(bytes);z.file(path,edit(await z.file(path)!.async('string')),{createFolders:false});return z.generateAsync({type:'uint8array',compression:'STORE'});}
afterEach(()=>vi.restoreAllMocks());
it('entfernt Teilwort, Unicode und überlappende Stellen, erhält die andere Dublette',async()=>{
 const source=await readDocx(await wordFixture(),signal()),s=source.sections[0]!.text,start=s.indexOf('Straße'),emoji=s.indexOf('😀');const marks=[{section:0,start:2,end:8,text:s.slice(2,8)},{section:0,start:6,end:12,text:s.slice(6,12)},{section:0,start,end:start+6,text:'Straße'},{section:0,start:emoji,end:emoji+2,text:'😀'}];
 const output=await writeDocx(source,marks,signal());await checker.verifyDocx(output,source,marks,signal());const text=(await readDocx(output,signal())).sections[0]!.text;expect(text.startsWith('No████')).toBe(true);expect(text.match(/Nora Bellini/g)).toHaveLength(1);expect(text).not.toContain('Straße');expect(text).not.toContain('😀');
 expect(()=>validateMarks(source,[{section:0,start:emoji+1,end:emoji+2,text:s.slice(emoji+1,emoji+2)}])).toThrow();const ref=s.indexOf('[F1]');expect(()=>validateMarks(source,[{section:0,start:ref,end:ref+4,text:'[F1]'}])).toThrow();expect(()=>validateMarks(source,[{section:0,start:0,end:s.length,text:s}])).toThrow();
});
it('entfernt Marker in Attributen, Vorschaubild, Kommentaren, Custom XML und Hyperlinkziel',async()=>{
 let input=await wordFixture({extra:{'docProps/thumbnail.png':'HIDDEN_THUMBNAIL'}});input=await change(input,'[Content_Types].xml',s=>s.replace('<Types ', '<Types ').replace('</Types>','<Default Extension="png" ContentType="image/png"/></Types>'));
 input=await change(input,'word/document.xml',s=>s.replace('<w:p>', '<w:p secret="HIDDEN_ATTRIBUTE">').replace('<w:t>Nora </w:t>','<w:t>Nora </w:t>'));
 input=await change(input,'word/_rels/document.xml.rels',s=>s.replace('</Relationships>','<Relationship Id="link" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" TargetMode="External" Target="https://example.invalid/HIDDEN_LINK"/></Relationships>'));
 const doc=await readDocx(input,signal()),output=await writeDocx(doc,[],signal());await checker.verifyDocx(output,doc,[],signal());expect(new TextDecoder().decode(output)).not.toContain('HIDDEN_');
});
it('begrenzt tatsächliches Inflate trotz gelogener Größen und prüft CRC',async()=>{
 const z=new JSZip();z.file('a.xml','123456789'.repeat(10000));const original=await z.generateAsync({type:'uint8array',compression:'DEFLATE'}),forged=original.slice(),d=new DataView(forged.buffer);d.setUint32(22,1,true);const end=forged.length-22,central=d.getUint32(end+16,true);d.setUint32(central+24,1,true);await expect(readWordZip(forged,signal())).rejects.toThrow('docxResources');
 const stored=await z.generateAsync({type:'uint8array',compression:'STORE'});stored[35]=stored[35]!^1;await expect(readWordZip(stored,signal())).rejects.toThrow();
});
it('blockiert doppelte ZIP-Pfade, Groß-/Kleinschreibung und Traversal',async()=>{
 for(const paths of [['a.xml','A.xml'],['../a.xml'],['/a.xml'],['a%2f.xml'],['a\\b.xml']]){const z=new JSZip();for(const path of paths)z.file(path,'test',{createFolders:false});await expect(readWordZip(await z.generateAsync({type:'uint8array'}),signal())).rejects.toThrow();}
 const z=new JSZip();z.file('a.xml','1');z.file('b.xml','2');const bytes=await z.generateAsync({type:'uint8array'});for(let i=0;i<bytes.length-5;i++){if(new TextDecoder().decode(bytes.subarray(i,i+5))==='b.xml')bytes[i]=97;}await expect(readWordZip(bytes,signal())).rejects.toThrow();
});
it('blockiert XLSX, OLE, ZIP-Verschlüsselung, falsche Endung und beschädigte Ausgabe',async()=>{
 const bytes=await wordFixture(),xlsx=await change(bytes,'[Content_Types].xml',s=>s.replace('wordprocessingml.document.main+xml','spreadsheetml.sheet.main+xml'));await expect(readDocx(xlsx,signal())).rejects.toThrow();await expect(readDocx(Uint8Array.from([0xd0,0xcf,0x11,0xe0,...Array(40).fill(0)]),signal())).rejects.toThrow();
 const encrypted=bytes.slice(),d=new DataView(encrypted.buffer);d.setUint16(6,1,true);d.setUint16(d.getUint32(encrypted.length-6,true)+8,1,true);await expect(readDocx(encrypted,signal())).rejects.toThrow();expect(()=>checkDocumentSelection([{name:'x.doc',size:400}])).toThrow();expect(()=>checkDocumentSelection([{name:'x.docx',size:DOCX_LIMITS.file+1}])).toThrow();
 const doc=await readDocx(bytes,signal()),output=await writeDocx(doc,[],signal());output[45]=output[45]!^1;await expect(checker.verifyDocx(output,doc,[],signal())).rejects.toThrow();
});
it('bricht während des Entpackens ab und beendet Überschreitung des Zeitbudgets',async()=>{
 const input=await wordFixture({compressed:true}),c=new AbortController();const work=readDocx(input,c.signal);c.abort();await expect(work).rejects.toThrow();let n=0;vi.spyOn(performance,'now').mockImplementation(()=>n++===0?0:DOCX_LIMITS.ms+1);await expect(readWordZip(input,signal())).rejects.toThrow('docxResources');
});
it('sperrt jeden Export bei ausgefallenem Prüfer',async()=>{
 const session=new WordSession(),{version}=await session.open(await wordFixture(),signal());vi.spyOn(checker,'verifyDocx').mockRejectedValue(new Error('docxVerify'));await expect(session.export([],version,signal())).rejects.toThrow('docxVerify');
});
it('sperrt veraltete Snapshots und Abbruch während der unabhängigen Nachkontrolle',async()=>{
 const session=new WordSession(),{version}=await session.open(await wordFixture(),signal());session.clear();await expect(session.export([],version,signal())).rejects.toThrow('docxVerify');
 const next=await session.open(await wordFixture(),signal());vi.spyOn(checker,'verifyDocx').mockImplementation(async()=>{session.clear();});await expect(session.export([],next.version,signal())).rejects.toThrow('docxVerify');
 const final=await session.open(await wordFixture(),signal()),c=new AbortController();vi.spyOn(checker,'verifyDocx').mockImplementation(async()=>{c.abort();});await expect(session.export([],final.version,c.signal)).rejects.toThrow();
});
it('sperrt versteckte Tabellenrevisionen und unlesbaren Rohtext',async()=>{
 const input=await wordFixture();for(const replacement of ['<w:body>HIDDEN_RAW','<w:body><w:tblPrChange/>'])await expect(readDocx(await change(input,'word/document.xml',s=>s.replace('<w:body>',replacement)),signal())).rejects.toThrow();
});

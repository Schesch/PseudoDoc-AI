import {expect,it} from 'vitest';
import {checkedPdfHits,checkedWordHits,wordParts} from './detected-hits';
import {WORD} from '../docx/types';
import {readDocx} from '../docx/read';
import {wordFixture} from '../../tests/docx-fixture';
import {writeDocx} from '../docx/write';
import {verifyDocx} from '../export/verify-docx';
import type {Span} from '../core/types';
import type {PdfDocument} from '../pdf/engine';
import type {PageSupport} from '../pdf/page-support';

const person=(text:string):Span=>({start:0,end:text.length,text,type:'PERSON',source:'ner',confidence:.9});
it('belegt jede Word-Wiederholung in unabhängig schreib- und prüfbaren Textläufen',async()=>{
 const signal=new AbortController().signal;
 const story=(tag:string,text:string)=>`<w:${tag} xmlns:w="${WORD}"><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:${tag}>`;
 const doc=await readDocx(await wordFixture({extra:{'word/header1.xml':story('hdr','Kopie: Luisa Lunwald'),'word/footer1.xml':story('ftr','Lunwald')},body:'<w:p><w:r><w:t>Luisa Lunwald</w:t></w:r></w:p><w:p><w:r><w:t>Lunwald</w:t></w:r></w:p><w:p><w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="1"/></w:r></w:p>'}),signal);
 const parts=doc.sections.flatMap((section,page)=>section.blocks.flatMap(block=>wordParts(page,block,block.text==='Luisa Lunwald'?[person(block.text)]:[])));
 const hits=checkedWordHits(doc,parts);
 expect(hits.map(h=>[doc.sections[h.page]!.kind,h.span.text])).toEqual([['body','Luisa Lunwald'],['body','Lunwald'],['header','Luisa Lunwald'],['footer','Lunwald']]);
 const marks=hits.map(h=>({section:h.page,...h.span}));
 const output=await writeDocx(doc,marks,signal);
 await verifyDocx(output,doc,marks,signal);
 for(const section of (await readDocx(output,signal)).sections)expect(section.text).not.toContain('Lunwald');
});
it('verwirft eine nicht vollständig lokalisierbare PDF-Wiederholung und erhält die Sperre dieser Seite',()=>{
 const term='Mara Linden',box={x0:0,y0:0,x1:60,y1:15};
 const doc={pageText:()=>term,pageSize:()=>({width:200,height:100}),spanBoxes:()=>[box]} as unknown as PdfDocument;
 const support:PageSupport[]=[0,1].map(page=>({page,searchable:true,characters:term.length,analysable:true,raster:true,imageCoverage:1,visibleWords:[{start:0,end:page===0?term.length:4,box}]}));
 const checked=checkedPdfHits(doc,support,[{page:0,offset:0,text:term,spans:[person(term)]},{page:1,offset:0,text:term,spans:[]}]);
 expect([...checked.unlocated]).toEqual([1]);expect(checked.hits.map(h=>[h.page,h.span.text])).toEqual([[0,term]]);
});

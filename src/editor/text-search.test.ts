import {it,expect} from 'vitest';
import {wordFixture} from '../../tests/docx-fixture';
import {readDocx} from '../docx/read';
import {writeDocx} from '../docx/write';
import {verifyDocx} from '../export/verify-docx';
import {searchHits} from './text-search';
import {initialState} from './state';
it('sucht Unicode ohne Absatzübergriff und bereinigt genau den gefundenen Word-Text',async()=>{
 const signal=new AbortController().signal,doc=await readDocx(await wordFixture({body:'<w:p><w:r><w:t>Linker Rand CAFÉ rechter Rand</w:t></w:r></w:p><w:p><w:r><w:t>Getrennt Nora</w:t></w:r></w:p><w:p><w:r><w:t>Testini daneben</w:t></w:r></w:p><w:p><w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="1"/></w:r></w:p>'}),signal);
 expect(searchHits('Nora Testini',initialState,null,doc)).toHaveLength(0);
 const hits=searchHits('cafe\u0301',initialState,null,doc),marks=hits.map(h=>({section:h.page,start:h.span.start,end:h.span.end,text:h.span.text}));expect(hits).toHaveLength(1);
 const out=await writeDocx(doc,marks,signal);await verifyDocx(out,doc,marks,signal);
 const text=(await readDocx(out,signal)).sections[0]!.text;expect(text).toContain('Linker Rand ████ rechter Rand');expect(text).toContain('Nora');expect(text).toContain('Testini');
});

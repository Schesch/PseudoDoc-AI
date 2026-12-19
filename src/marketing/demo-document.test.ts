import {expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import {demoLines} from './demo-document';
import prepared from '../generated/demo-findings.json';
import models from '../../scripts/browser-models.json';

it('verankert die sechs echten Kurzbriefanalysen exakt am sichtbaren Text',()=>{
 expect(prepared.modelRevision).toBe(models.models.find(m=>m.key==='gliner-2.5')?.revision);
 for(const lang of ['de','it','en'] as const)for(const format of ['pdf','docx'] as const){
  const text=demoLines(lang,format).join('\n\n'),doc=prepared.documents[`${lang}-${format}`];
  expect(createHash('sha256').update(text).digest('hex')).toBe(doc.sha256);
  for(const span of doc.spans)expect(text.slice(span.start,span.end)).toBe(span.text);
  expect(doc.spans.filter(s=>s.type==='DATE')).toHaveLength(3);
  expect(doc.spans.filter(s=>s.type==='PROJECT').map(s=>s.text)).toEqual([
   ({de:'Projekt Lärche',it:'Progetto Larice',en:'Larch Project'})[lang]
  ]);
 }
});

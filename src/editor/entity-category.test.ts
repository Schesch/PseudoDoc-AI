import {describe,expect,it} from 'vitest';
import {MANUAL_TYPES} from './state';
import {entityCategory,categoryLabels} from './entity-category';
describe('Entitätskategorien',()=>{
 it('ordnet jeden bekannten Typ genau einer Kategorie mit DE/IT/EN-Label zu',()=>{
  for(const type of MANUAL_TYPES)expect(categoryLabels[entityCategory(type)].it).toBeTruthy();
  expect([entityCategory('PERSON'),entityCategory('EMAIL'),entityCategory('BANK-ACCOUNT'),entityCategory('DATE'),entityCategory('CASE-ID')]).toEqual(['person','contact','finance','date','identifier']);
 });
 it('vergibt für unbekannte Modelllabels keine neue Farbe',()=>expect(entityCategory('NEW-MODEL-LABEL')).toBe('other'));
});

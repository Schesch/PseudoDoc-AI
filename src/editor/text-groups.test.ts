import {describe,it,expect} from 'vitest';
import {findText,hitGroups,normalizedText} from './text-groups';
import {initialState,reducer,type Hit,type State} from './state';
const hit=(id:string,text:string,page=0,manual=false):Hit=>({id,page,label:id,span:{text,start:0,end:text.length,type:'PERSON',source:manual?'manual':'ner',confidence:1},accepted:true,reviewed:false});
describe('dokumentweite Textgruppen',()=>{
 it('vereinigt NFC, Großschreibung, Leerraum und Silbentrennung, hält manuelle Gruppen separat',()=>{
  const hits=[hit('a','Nora MüLler'),hit('b','NORA Mu\u0308ller',1),hit('c','Nora Mül-\r\nler',2),hit('d','Nora Müller',1,true)];
  const groups=hitGroups(hits);expect(groups.map(g=>g.items.length)).toEqual([3,1]);expect(groups[0]!.pages).toEqual([0,1,2]);
  const s:State={...initialState,status:'ready',hits};const next=reducer(s,{type:'decide',id:'a',scope:'document',accepted:false});
  expect(next.hits.map(h=>h.accepted)).toEqual([false,false,false,true]);expect(next.past).toHaveLength(1);expect(reducer(next,{type:'undo'}).hits).toEqual(hits);
  expect(hitGroups(reducer(s,{type:'decide',id:'b',scope:'one',accepted:false}).hits)[0]!.visible).toBe(1);
 });
 it('bildet Suchpositionen nach Unicode-Faltung exakt auf den Originaltext ab',()=>{
  const text='CAFÉ Cafe\u0301 Straße STRASSE Nora Mül-\nler';
  expect(findText(text,'café').map(m=>text.slice(m.start,m.end))).toEqual(['CAFÉ','Cafe\u0301']);
  expect(findText(text,'strasse').map(m=>m.text)).toEqual(['Straße','STRASSE']);
  expect(findText('ß','s')).toHaveLength(0);expect(findText(text,'nora müller')[0]?.text).toBe('Nora Mül-\nler');
  expect(normalizedText('Nord-Süd')).not.toBe(normalizedText('NordSüd'));
 });
 it('wendet eine explizite Mehrfachauswahl seitenübergreifend in einem Undo-Schritt an',()=>{
  const hits=[hit('a','Nora',0),hit('b','Ada',1),hit('c','Lina',2)],s:State={...initialState,status:'ready',hits};
  const next=reducer(s,{type:'batch',ids:['a','c'],redact:false});expect(next.hits.map(h=>h.accepted)).toEqual([false,true,false]);
  expect(next.past).toHaveLength(1);expect(reducer(next,{type:'undo'}).hits).toEqual(hits);
 });
});

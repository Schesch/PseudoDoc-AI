import {describe,it,expect} from 'vitest';
import {manualHit,wordRange} from './TextSelection';
import {characterAt} from '../pdf/character-map';
describe('direkte Textauswahl',()=>{
 it('erhält Quelloffsets, Nachbarzeichen und Unicode-Wortgrenzen',()=>{
  expect(manualHit(2,'A  Nora Testini B',2,15)?.span).toMatchObject({start:3,end:15,text:'Nora Testini'});
  expect(wordRange('A Café-Testini B',7,8)).toEqual({start:2,end:14});
  expect(manualHit(0,'  ',0,2)).toBeNull();
 });
 it('liefert nur gezeichnete Zeichen und schneidet keine Surrogate',()=>{
  const map={text:'A 😀\n',lines:new Int32Array([0,0,0,0,-1]),points:new Float32Array([0,0,8,12,8,0,12,12,12,0,24,12,12,0,24,12,0,0,0,0])};
  expect(characterAt(map,4,6)).toEqual({start:0,end:1});expect(characterAt(map,17,6)).toEqual({start:2,end:4});expect(characterAt(map,10,6)).toBeNull();expect(characterAt(map,100,100)).toBeNull();
 });
});

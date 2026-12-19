import {describe,expect,it} from 'vitest';
import {detectAll} from './pipeline';
import {propagateOccurrences,type DetectionPart} from './occurrences';
import type {EntityType,Span} from '../core/types';

function model(text:string, value:string, type:EntityType='PERSON'):Span {
 const start=text.indexOf(value);
 return {text:value,start,end:start+value.length,type,source:'ner',confidence:.9};
}
const detect=async(text:string)=>(await detectAll(text)).map(s=>[s.type,s.text]);
describe('Synthetische Kontextregeln für Kanzleikorrespondenz',()=>{
 it('trennt Mailadressen einschließlich Zeilenumbruch von schemafreien Webadressen und Satzzeichen',async()=>{
  expect(await detect('Besuchen Sie www.nebelhof.example, atelier.example/praxis. E-Mail: eva@atelier.example.')).toEqual([
   ['URL','www.nebelhof.example'],['URL','atelier.example/praxis'],['EMAIL','eva@atelier.example']]);
  expect(await detect('Kontakt eva@rubin-\nhain.example.')).toEqual([['EMAIL','eva@rubin-\nhain.example']]);
  expect(await detect('Kontakt eva@rubin.\nhaus.example')).toEqual([['URL','haus.example']]);
  expect(await detect('www. allein, text.unbekannt oder nur .example.')).toEqual([]);
 });
 it.each([
  ['Ihr Zeichen:','RK-AL-207'],['Unser Zeichen','2028/0142-RK'],['Aktenzeichen','ZW-2028-703'],
  ['Rif.','28/1734'],['Vs. rif.','TN-XY-209'],['Ns. rif.','204/2032'],
  ['Our ref.','RZ-2031-715'],['Your reference:','LB-122-113'],
 ])('erkennt nur den Wert nach %s',async(label,value)=>{
  expect(await detect(label+'\n'+value+'.')).toEqual([['CASE-ID',value]]);
 });
 it.each(['Rechnung Nr.','Honorarnote Nr.','Fattura n.','Invoice No.','Invoice'])('erkennt die Belegnummer nach %s',async label=>{
  expect(await detect(label+' 2030-185')).toEqual([['DOCUMENT-ID','2030-185']]);
 });
 it('lässt Aufzählungen, Betrag und gewöhnliche Referenzwörter aus',async()=>{
  expect(await detect('Nr. 1. Ihr Zeichen ist bekannt. Riforma-2027. Invoice total EUR 1,250.00.')).toEqual([]);
 });
 it('nutzt den expliziten Steuerkontext gegenüber Telefonnummer oder elfstelliger USt-Heuristik',async()=>{
  expect(await detect('Steuer-ID: 00000000028. Tax identification number: 000-00-0037.')).toEqual([
   ['TAX-ID','00000000028'],['TAX-ID','000-00-0037']]);
  expect(await detect('P.IVA IT 00000000037.')).toEqual([['VAT-ID','IT 00000000037']]);
  expect(await detect('IT\n00000000037')).toEqual([['VAT-ID','00000000037']]);
 });
 it.each(['30.09.–04.11.2026','29/02–14/03/2028','30 Sep–4 Nov 2030'])('erfasst den Zeitraum %s mit demselben Endjahr',async value=>{
  expect(await detect('Frist '+value)).toEqual([['DATE',value]]);
 });
 it('trennt Versionsnummer, unmöglichen Bereichsanfang, Termin und BIC',async()=>{
  expect(await detect('Version 1.2.2024, v1.2.2024 und Build 11.2.2024.')).toEqual([]);
  expect(await detect('Frist 29.02.–14.03.2025')).not.toContainEqual(['DATE','29.02.–14.03.2025']);
  expect(await detect('Im Oktober 2030 um 14:20. BIC: FIKTIT2BXXX.')).toEqual([
   ['DATE','Oktober 2030'],['DATE','14:20'],['BANK-ACCOUNT','FIKTIT2BXXX']]);
  expect(await detect('Verhältnis 10:30. BIC: KURZ.')).toEqual([]);
 });
 it.each([
  ['„Projekt Föhre“','Projekt Föhre'],['Wohnanlage „Am Eichrain“','Am Eichrain'],
  ['Bauvorhaben Abendrot','Bauvorhaben Abendrot'],['«Progetto Rubino»','Progetto Rubino'],
  ['Complesso residenziale «Villa Ambra»','Villa Ambra'],['“Hawthorn Project”','Hawthorn Project'],
  ['Project Aster','Project Aster'],['The Silver Birch Project','Silver Birch Project'],['Il progetto «Rubino»','Rubino'],['Progetto Caffè','Progetto Caffè'],
 ])('erkennt Eigennamen in %s',async(text,want)=>{
  expect(await detect(text)).toContainEqual(['PROJECT',want]);
 });
 it('lässt allgemeine Projekterwähnungen und Gattungsnamen lesbar',async()=>{
  expect(await detect('Das Projekt wurde fertig. Il progetto sarà pronto. The Project was delayed. Project management takes time.')).toEqual([]);
 });
});
describe('Dokumentweite Weitergabe auf originalen UTF-16-Positionen',()=>{
 it('findet exakte frühere und spätere Vorkommen nach derselben Faltung wie die Liste',()=>{
  const value='Große Blüte', heading='Anlage GROẞE   BLU\u0308TE und Große Blü-\nte.';
  const parts=[{text:heading,spans:[]},{text:value,spans:[model(value,value,'ORGANIZATION')]},{text:'xGroße Blüte. Große Blüten.',spans:[]}];
  const result=propagateOccurrences(parts);
  expect(result[0]?.map(s=>s.text)).toEqual(['GROẞE   BLU\u0308TE','Große Blü-\nte']);
  for(const s of result[0]!) expect(heading.slice(s.start,s.end)).toBe(s.text);
  expect(result[2]).toEqual([]);
 });
 it('verlangt beim abgeleiteten Nachnamen eine eigenständige großgeschriebene Form und einen Vornamen',()=>{
  const names='Drina Dornthal, Ingmar Bach-Kern, Ada Mai, Erik Sommer, Frau Himmel, Nora Li';
  const targets='Dornthal dornthal Dornthaler Klein-Dornthal. Bach-Kern Bach-Kernlein. Mai Sommer Himmel Li.';
  const values=names.split(', ');
  const result=propagateOccurrences([{text:targets,spans:[]},{text:names,spans:values.map(v=>model(names,v))}]);
  expect(result[0]?.map(s=>s.text)).toEqual(['Dornthal','Bach-Kern']);
 });
 it('überträgt weder Platzhalter noch häufige eigenständige Wörter aus einer Modellverwechslung',()=>{
  const text='Team ____', rest='Im Team stand ____ für einen freien Platz.';
  expect(propagateOccurrences([{text,spans:[model(text,'Team','ORGANIZATION'),model(text,'____')]},{text:rest,spans:[]}])[1]).toEqual([]);
 });
 it('ergänzt einen einzelnen OCR-Abstand nur bei nachgewiesenem Doppelnamen auf einer Bildseite',()=>{
  const name='Mara Tannen-Kofle r', other='Tannen-Kofle r, Tan nen-Kofler in Kürze. Kofler und Tannen-Koflx r.';
  const parts:DetectionPart[]=[{text:name,spans:[model(name,name)],ocr:true},{text:other,spans:[],ocr:true},{text:other,spans:[],ocr:false}];
  const result=propagateOccurrences(parts);
  expect(result[1]?.map(s=>s.text)).toEqual(['Tannen-Kofle r','Tan nen-Kofler']);
  expect(result[2]).toEqual([]);
 });
 it('leitet Orte aus postalischem Kontext ab und bewahrt vollständige Anschriften',()=>{
  const address='Kirschweg 9, 39120 Erlenfeld', text='Erlenfeld, im Dezember. Die Zahl 20001 allein.';
  const [a,b]=propagateOccurrences([{text:address,spans:[model(address,address,'ADDRESS')]},{text,spans:[]}]);
  expect(a?.map(s=>s.text)).toEqual([address]);expect(b?.map(s=>s.text)).toEqual(['Erlenfeld']);
 });
 it('verwechselt fünfstellige Beträge und Mengen weder mit Postleitzahlen noch mit Städten',()=>{
  const text='10000 Euro. Die Zahlung von 21000 Franken.\n20000 EUR, 32000 Stück.';
  expect(propagateOccurrences([{text,spans:[]}])).toEqual([[]]);
 });
 it('erhält bereits erkannte Ränder bei überlappenden Vorschlägen',()=>{
  const a='Firma Lindenwald Büro',b='Lindenwald Büro Nord',text=a+' Nord';
  const result=propagateOccurrences([{text:a,spans:[model(a,a,'ORGANIZATION')]},{text,spans:[model(text,b,'ORGANIZATION')]}]);
  for(const ch of text.matchAll(/\S/gu))expect(result[1]!.some(s=>s.start<=ch.index!&&s.end>ch.index!)).toBe(true);
 });
});

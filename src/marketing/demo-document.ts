import type {Locale} from '../i18n/editor';
import {demoCopy} from './demo-copy';

export type DemoFormat='pdf'|'docx';
export function demoLines(lang:Locale,format:DemoFormat){
 const d=demoCopy[lang],name='Markus Thaler-Pichler',word=format==='docx';
 return [d.client,d.date,d.subject,name+' '+d.first,d.next+' '+d.appointment+d.after,d.contact+' · '+d.address,
  'm.thaler-pichler@mail.example',d.account+' · IT60 X054 2811 1010 0000 0123 456',d.signed+' · '+(word?d.client:name),...(word?[d.foot+' · '+name]:[])];
}

import type {GraphicChoices} from '../graphics/review';
import {readDocx} from './read';
import {writeDocx} from './write';
import {verifyDocx} from '../export/verify-docx';
import {assertDocx,type WordMark} from './types';
/** Originalbytes bleiben ausschließlich im Worker-RAM. Jede neue Sitzung entwertet ältere Exporte. */
export class WordSession {
 private original:Uint8Array|null=null;private version=0;
 clear(){this.original=null;this.version++;}
 async open(bytes:Uint8Array,signal:AbortSignal){this.original=null;const version=++this.version,document=await readDocx(bytes,signal);assertDocx(version===this.version,'docxVerify');signal.throwIfAborted();this.original=bytes;return {document,version};}
 async export(marks:WordMark[],version:number,signal:AbortSignal,choices:GraphicChoices={}){
  assertDocx(this.original&&version===this.version,'docxVerify');
  const source=await readDocx(this.original,signal),bytes=await writeDocx(source,marks,signal,choices);
  await verifyDocx(bytes,source,marks,signal,choices);signal.throwIfAborted();assertDocx(version===this.version,'docxVerify');return bytes;
 }
}

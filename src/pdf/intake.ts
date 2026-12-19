import {inspectPdf} from './pdf-guard';
import type {PdfDocument} from './engine';
export const MAX_FILE_BYTES = 100_000_000;
export const MAX_PAGES = 100;
export const MAX_PAGE_PIXELS = 12_000_000;
export class IntakeError extends Error { constructor(readonly code: 'oneFile'|'fileSize'|'pdfOnly'|'invalidPdf'|'encrypted'|'signed'|'resources') { super(code); } }
export function checkSelection(files: readonly Pick<File,'name'|'size'>[]) {
 if(files.length!==1) throw new IntakeError('oneFile');
 const file=files[0]!;
 if(!Number.isSafeInteger(file.size)||file.size<1) throw new IntakeError('invalidPdf');
 if(file.size>MAX_FILE_BYTES) throw new IntakeError('fileSize');
 if(!file.name.toLowerCase().endsWith('.pdf')) throw new IntakeError('pdfOnly');
}
export function checkPdf(bytes:Uint8Array) {
 if(bytes.length>MAX_FILE_BYTES) throw new IntakeError('fileSize');
 if(!new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-')) throw new IntakeError('invalidPdf');
 try {
  const info=inspectPdf(bytes);
  if(info.signatureFields) throw new IntakeError('signed');
  if(info.pageCount<1||info.pageCount>MAX_PAGES) throw new IntakeError('resources');
 } catch(error) {
  if(error instanceof IntakeError) throw error;
  if(error && typeof error==='object' && 'reason' in error && error.reason==='password-protected') throw new IntakeError('encrypted');
  throw new IntakeError('invalidPdf');
 }
}
export function checkPageResources(doc:PdfDocument) {
 if(doc.pageCount()>MAX_PAGES) throw new IntakeError('resources');
 for(let page=0;page<doc.pageCount();page++) {
  const {width,height}=doc.pageSize(page);
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||Math.ceil(width*3)*Math.ceil(height*3)>MAX_PAGE_PIXELS) throw new IntakeError('resources');
 }
}

import {expect,it} from 'vitest';
import {checkSelection,MAX_FILE_BYTES} from './intake';
it('100 MB dezimal vor arrayBuffer, Format und genau eine Datei',()=>{
 expect(()=>checkSelection([{name:'test.pdf',size:MAX_FILE_BYTES}])).not.toThrow();
 expect(()=>checkSelection([{name:'test.pdf',size:MAX_FILE_BYTES+1}])).toThrow('fileSize');
 expect(()=>checkSelection([{name:'test.docx',size:20}])).toThrow('pdfOnly');
 expect(()=>checkSelection([])).toThrow('oneFile');
 expect(()=>checkSelection([{name:'test.pdf',size:0}])).toThrow('invalidPdf');
});

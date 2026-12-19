import {DOCX_LIMITS,DocxError} from './types';
import {checkSelection,IntakeError} from '../pdf/intake';
export function checkDocumentSelection(files:readonly Pick<File,'name'|'size'>[]):'pdf'|'docx'{
 if(files.length!==1)throw new IntakeError('oneFile');const f=files[0]!;
 if(/\.docx$/i.test(f.name)){if(!Number.isSafeInteger(f.size)||f.size<22)throw new DocxError('docxInvalid');if(f.size>DOCX_LIMITS.file)throw new DocxError('docxResources');return 'docx';}
 if(/\.pdf$/i.test(f.name)){checkSelection(files);return 'pdf';}throw new DocxError('docxUnsupported');
}

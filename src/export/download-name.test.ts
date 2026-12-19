import {expect,it} from 'vitest';
import {downloadName} from './download-name';
it.each([['Brief Mai.pdf','pdf','Brief Mai_pseudodoc_redacted.pdf'],['Fattura.V2.DOCX','docx','Fattura.V2_pseudodoc_redacted.docx'],['Lettera_pseudodoc_redacted_pseudodoc_redacted.docx','docx','Lettera_pseudodoc_redacted.docx']] as const)('bewahrt den Basisnamen und hängt das Suffix genau einmal an', (input,kind,expected)=>expect(downloadName(input,kind)).toBe(expected));

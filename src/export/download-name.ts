export function downloadName(name:string,kind:'pdf'|'docx'){
 const base=name.replace(/\.(?:pdf|docx|dotx|xml)$/i,'').replace(/(?:_pseudodoc_redacted)+$/i,'');
 return base+'_pseudodoc_redacted.'+kind;
}

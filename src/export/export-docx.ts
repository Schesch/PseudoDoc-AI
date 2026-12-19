import {canExport,acceptedHits,type State} from '../editor/state';
import type {DocxClient} from '../docx/client';
import {imageChoice,type GraphicChoices} from '../graphics/review';
import {assertDocx,sectionImages,type WordDocument} from '../docx/types';
export async function exportDocx(doc:WordDocument,state:State,client:DocxClient,signal:AbortSignal){
 assertDocx(state.kind==='docx'&&state.status==='ready'&&canExport(state)&&state.pageCount===doc.sections.length&&state.boxes.length===0,'docxVerify');
 const hits=acceptedHits(state),marks=hits.map(h=>({section:h.page,start:h.span.start,end:h.span.end,text:h.span.text}));const choices:GraphicChoices={};
 for(const [index,section] of doc.sections.entries())for(const im of sectionImages(section)){
  choices[im.id]=imageChoice(state.pageSupport[index]!.graphics??[],im.id,state.graphicChoices);
 }
 const imageMasks=Object.values(choices).reduce((n,c)=>n+(c.mode==='remove'?1:c.boxes.length),0);
 const bytes=await client.export(marks,signal,choices);signal.throwIfAborted();return {bytes,redactionCount:marks.length+imageMasks,appliedHits:marks.length,checkedPages:doc.sections.length,ocrPages:0};
}

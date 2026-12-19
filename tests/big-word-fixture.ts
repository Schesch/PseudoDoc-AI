import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import {encodePixels} from '../src/docx/media';
import {REL,WORD} from '../src/docx/types';

// Ein A4-Medium wird im ersten und im regulären Briefkopf verschieden behandelt.
export async function bigWordFixture(){
 const z=await JSZip.loadAsync(await readFile('fixtures/business/letter.docx'));
 const width=2482,height=3508,rgba=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4;rgba[i]=x<400?239:40;rgba[i+1]=y<200?40:122;rgba[i+2]=165;rgba[i+3]=255;
 }
 z.file('word/media/logo.png',encodePixels({width,height,rgba}),{createFolders:false});
 const items=Array.from({length:46},(_,i)=>`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${[1,2,1][i]??3}"/></w:numPr></w:pPr><w:r><w:t>Punkt ${i+1}</w:t></w:r></w:p>`).join('');
 const edit=async(path:string,a:string,b:string)=>z.file(path,(await z.file(path)!.async('string')).replace(a,b),{createFolders:false});
 await edit('word/document.xml','<w:sectPr>',items+'<w:sectPr>');
 const abstract=(id:number,fmt:string,label:string)=>`<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${label}"/></w:lvl></w:abstractNum>`;
 const defs=[abstract(1,'decimal','%1.'),abstract(2,'bullet','•'),...[1,2,3].map(id=>`<w:num w:numId="${id}"><w:abstractNumId w:val="${id===3?2:1}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${id===1?3:1}"/></w:lvlOverride></w:num>`)];
 z.file('word/numbering.xml',`<w:numbering xmlns:w="${WORD}">${defs.join('')}</w:numbering>`,{createFolders:false});
 await edit('word/_rels/document.xml.rels','</Relationships>',`<Relationship Id="numbering" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`);
 await edit('[Content_Types].xml','</Types>','<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>');
 return z.generateAsync({type:'nodebuffer',compression:'STORE'});
}

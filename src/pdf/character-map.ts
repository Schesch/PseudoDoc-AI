import type * as m from 'mupdf';
import type {PdfBox} from './engine';

// Einmal pro Seite lesen. OCR-Abgleich, Overlays und Export beziehen sich auf denselben Textindex.
export function characterMap(page:m.PDFPage){
 const structured=page.toStructuredText('preserve-whitespace');
 try{
  const text=structured.asText();
  if(text.length>160000)throw Error('text-coordinate-budget');
  const points=new Float32Array(4*text.length),lines=new Int32Array(text.length).fill(-1);
  let at=0,line=0;
  function next(value:string){
   if(text.slice(at,at+value.length)!==value)throw Error('ambiguous-text-index');
   at+=value.length;
  }
  structured.walk({
   onChar(c,_origin,font,_size,q){
    try{
     const start=at;next(c);
     if(!q.every(Number.isFinite))throw Error('glyph-geometry');
     const rect=[Math.min(q[0],q[2],q[4],q[6]),Math.min(q[1],q[3],q[5],q[7]),Math.max(q[0],q[2],q[4],q[6]),Math.max(q[1],q[3],q[5],q[7])];
     for(let i=start;i<at;i++){points.set(rect,4*i);lines[i]=line;}
    }finally{font.destroy();}
   },
   endLine(){next('\n');line++;},endTextBlock(){next('\n');line++;}
  });
  if(at!==text.length)throw Error('ambiguous-text-index');
  return {text,points,lines};
 }finally{structured.destroy();}
}
export function characterBoxes(map:ReturnType<typeof characterMap>,start:number,end:number):PdfBox[]{
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>map.text.length||
   /[\uDC00-\uDFFF]/.test(map.text[start]??'')||/[\uDC00-\uDFFF]/.test(map.text[end]??''))throw Error('Ungültige PDF-Textposition');
 const boxes:PdfBox[]=[];let last=-1;
 for(let i=start;i<end;i++){
  const line=map.lines[i]!;if(line===-1)continue;const k=i*4;
  const b={x0:map.points[k]!,y0:map.points[k+1]!,x1:map.points[k+2]!,y1:map.points[k+3]!};
  if(line!==last){boxes.push(b);last=line;}else{
   const prev=boxes[boxes.length-1]!;boxes[boxes.length-1]={x0:Math.min(b.x0,prev.x0),x1:Math.max(b.x1,prev.x1),y0:Math.min(b.y0,prev.y0),y1:Math.max(b.y1,prev.y1)};
  }
 }
 if(!boxes.length)throw Error('PDF-Textposition nicht sicher zuordenbar');
 return boxes;
}
export function characterAt(map:ReturnType<typeof characterMap>,x:number,y:number){
 if(!Number.isFinite(x)||!Number.isFinite(y))return null;
 for(let i=0;i<map.text.length;i++){
  const k=i*4;if(map.lines[i]===-1||/\s/.test(map.text[i]!))continue;
  if(x>=map.points[k]!&&x<=map.points[k+2]!&&y>=map.points[k+1]!&&y<=map.points[k+3]!){
   const start=/[\uDC00-\uDFFF]/.test(map.text[i]!)?i-1:i;
   return {start,end:start+(map.text.codePointAt(start)!>0xffff?2:1)};
  }
 }
 return null;
}

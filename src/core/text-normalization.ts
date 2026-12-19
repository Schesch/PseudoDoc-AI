/** Normalisierung mit Rückabbildung auf unveränderte UTF-16-Quellpositionen.
 * Nur weiche Trennung und Bindestrich am Zeilenende werden zusammengezogen. */
export function foldedText(raw:string){
 let text='';const starts:number[]=[],ends:number[]=[];
 let joinIndex=0;
 const joins=[...raw.matchAll(/(\p{L})[-\u00ad]\r?\n[ \t]*(?=\p{L})/gu)].map(m=>({start:m.index!+m[1]!.length,end:m.index!+m[0].length}));
 for(const m of raw.matchAll(/\P{M}\p{M}*|\p{M}+/gu)){
  const at=m.index!,piece=m[0];
  if(piece==='\u00ad')continue;
  while(joins[joinIndex]&&at>=joins[joinIndex]!.end)joinIndex++;
  if(joins[joinIndex]&&at>=joins[joinIndex]!.start)continue;
  const value=piece.normalize('NFC').toLowerCase().replace(/ß/g,'ss').replace(/ς/g,'σ');
  if(/^\s+$/u.test(value)){
   if(text.endsWith(' ')){ends[ends.length-1]=at+piece.length;continue;}
   text+=' ';starts.push(at);ends.push(at+piece.length);continue;
  }
  text+=value;for(let n=0;n<value.length;n++){starts.push(at);ends.push(at+piece.length);}
 }
 return {text,starts,ends};
}
export const normalizedText=(s:string)=>foldedText(s).text.trim();

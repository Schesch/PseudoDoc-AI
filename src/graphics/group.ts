import type {GraphicRegion} from './review';
export interface GraphicEntry {id:string;page:number;region?:GraphicRegion}
export function groupGraphics<T extends GraphicEntry>(items:readonly T[]):T[][]{
 const groups:T[][]=[];
 for(const item of items){
  const r=item.region;if(!r?.optional)continue;
  const match=r.appearance?groups.find(g=>{const p=g[0]!.region!;return p.appearance===r.appearance&&Object.keys(r.box).every(k=>Math.abs(r.box[k as keyof typeof r.box]-p.box[k as keyof typeof p.box])<=2);}):undefined;
  if(match)match.push(item);else groups.push([item]);
 }
 return groups;
}

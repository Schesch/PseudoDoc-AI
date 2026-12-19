import type {PdfBox} from '../pdf/engine';

// Eng stehende parallele Balken können einen Code bilden. Einzelne Rahmen und
// weit auseinander liegende Tabellenlinien ergeben keine solche Gruppe.
export class ParallelBars{
 private readonly series=new Map<string,{first:number;last:number;bars:number;thickness:number;longest:number;start:number;end:number}>();
 readonly boxes:PdfBox[]=[];
 constructor(private vertical:boolean,private scale:number){}
 add(cross:number,start:number,end:number){
  const step=Math.max(2,Math.round(this.scale*2)),key=Math.round(start/step)+'/'+Math.round(end/step);
  let s=this.series.get(key);
  if(s&&cross-s.last>Math.min(24*this.scale,(end-start)*.35)){this.finish(s);this.series.delete(key);s=undefined;}
  if(!s){s={first:cross,last:cross,bars:1,thickness:1,longest:1,start,end};this.series.set(key,s);if(this.series.size>16384)throw Error('graphic-geometry-budget');return;}
  if(cross===s.last+1)s.thickness++;else{s.bars++;s.thickness=1;}
  s.longest=Math.max(s.longest,s.thickness);s.last=cross;s.start=Math.min(s.start,start);s.end=Math.max(s.end,end);
 }
 private finish(s:{first:number;last:number;bars:number;longest:number;start:number;end:number}){
  if(s.bars<7||s.longest>(s.end-s.start)*.35)return;
  const cross0=s.first/this.scale,cross1=(s.last+1)/this.scale,start=s.start/this.scale,end=s.end/this.scale;
  this.boxes.push(this.vertical?{x0:cross0,y0:start,x1:cross1,y1:end}:{x0:start,y0:cross0,x1:end,y1:cross1});
  if(this.boxes.length>512)throw Error('graphic-geometry-budget');
 }
 collect(){for(const s of this.series.values())this.finish(s);return this.boxes;}
}

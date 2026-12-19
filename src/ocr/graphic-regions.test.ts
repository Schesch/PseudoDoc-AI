import {expect,it} from 'vitest';
import {corroborateWords,graphicRegions,includeImages} from './graphic-regions';
import {effectiveChoice,masks,type GraphicRegion} from '../graphics/review';
import type {OcrPage} from './text';
const evidence:OcrPage={text:'Bellini Bellini',confidence:99,words:[100,230].map((x,i)=>({text:'Bellini',box:{x0:x,y0:100,x1:x+70,y1:120},start:i*8,end:i*8+7,confidence:90,line:0}))};
it('hält Entscheidungen für mehrere Bilder trotz ersetzter Teilobjekte getrennt',()=>{
 const boxes=[{x0:10,y0:10,x1:30,y1:30},{x0:60,y0:60,x1:80,y1:80}];
 const regions:GraphicRegion[]=boxes.map((box,i)=>({id:'p0g'+i,box,optional:true,reason:'layout'}));
 includeImages(regions,boxes,{width:200,height:200},0);
 expect(regions).toHaveLength(2);expect(new Set(regions.map(r=>r.id)).size).toBe(2);
 const choices={[regions[0]!.id]:{mode:'remove' as const,boxes:[]}};
 expect(masks(regions[0]!,choices)).toEqual([boxes[0]]);
 expect(effectiveChoice(regions[1]!,choices)?.mode).toBe('keep');
 expect(masks(regions[1]!,choices)).toEqual([]);
});
it.each([[20,0],[0,8],[130,0]])('sperrt versetzte, flache oder doppelt zugeordnete Digitalboxen', (dx,dy)=>{
 const doc={pageText:()=>evidence.text,spanBoxes:(_p:number,start:number)=>{const x=start===0?100+dx:230;return [{x0:x,x1:x+70,y0:100+dy,y1:120-dy}];}};
 expect(corroborateWords(doc,0,evidence)).toBeNull();
});
it('verwirft einzelne Restpixel als Rauschen gemäß Gestaltungsvorgabe',()=>{
 const rgba=new Uint8ClampedArray(4*100*100).fill(255);rgba[(50*100+70)*4]=251;
 expect(graphicRegions(rgba,100,100,[],1,0,{width:100,height:100})).toEqual([]);
});
it('lässt unzuverlässige Einzelzeichen sichtbar zur Grafikprüfung stehen',()=>{
 const data=new Uint8ClampedArray(120*120*4).fill(255);data[(55*120+55)*4]=10;
 const word={text:'I',confidence:1,start:0,end:1,line:0,box:{x0:48,x1:60,y0:46,y1:65}};
 expect(graphicRegions(data,120,120,[word],1,0,{width:120,height:120})).toHaveLength(1);
});
it('behält mehr als 128 Grafikobjekte ohne erzwungene Schwärzung',()=>{
 const w=1000,h=850,data=new Uint8ClampedArray(w*h*4).fill(255);
 function dot(x:number,y:number){data[(y*w+x)*4]=40;data[(y*w+x)*4+1]=60;data[(y*w+x)*4+2]=80;}
 for(let i=0;i<129;i++){const x=4+(i%16)*60,y=4+Math.floor(i/16)*60;for(let j=0;j<10;j++)for(let k=0;k<10;k++)dot(x+k,y+j);}
 for(let n=0;n<22;n++){dot(600+n,700+n);dot(600+n,721-n);}
 const regions=graphicRegions(data,w,h,[],1,0,{width:w,height:h});expect(regions.filter(r=>r.uncertain)).toHaveLength(0);expect(regions.length).toBeGreaterThan(128);
});
it('verspricht für eine isolierte gezeichnete Spur keine Texterkennung',()=>{
 const w=200,h=130,pixels=new Uint8ClampedArray(w*h*4).fill(255);
 const ink=(x:number,y:number,c:number[])=>pixels.set([...c,255],4*(y*w+x));
 for(let y=12;y<42;y++)for(let x=8;x<65;x++)ink(x,y,[30,120,170]);
 for(let x=82;x<120;x++)ink(x,66+Math.floor(11*Math.sin(x/4)),[35,30,41]);
 const r=graphicRegions(pixels,w,h,[],1,0,{width:w,height:h});
 expect(r.filter(v=>v.uncertain)).toHaveLength(0);
});
it('maskiert eine Gruppe gleichartig langer Codebalken und erhält einzelne Rahmen',()=>{
 const w=200,h=90,data=new Uint8ClampedArray(w*h*4).fill(255);
 for(let y=16;y<74;y++)for(let k=0;k<15;k++)for(let dx=0;dx<2;dx++)data.set([8,8,8,255],4*(y*w+22+5*k+dx));
 const r=graphicRegions(data,w,h,[],1,0,{width:w,height:h});
 expect(r.some(p=>p.uncertain&&p.box.x0<=22&&p.box.x1>=94&&p.box.y0<=16&&p.box.y1>=74)).toBe(true);
});

import {separateEmblems} from './graphic-design';
import type {PdfBox} from '../pdf/engine';
it('behält die Emblemtrennung im Analysebild, ohne jeden Überdruck automatisch zu schwärzen',()=>{
 const w=150,h=150,data=new Uint8ClampedArray(w*h*4).fill(255);
 const dot=(x:number,y:number,r:number,g:number,b:number)=>data.set([r,g,b,255],4*(y*w+x));
 for(let y=10;y<125;y++)for(let x=10;x<125;x++)if(Math.hypot(x-68,y-68)<52)dot(x,y,30,140,152);
 for(let x=42;x<91;x++)dot(x,70+Math.round(7*Math.sin(x/8)),121,15,36);
 for(let y=37;y<51;y++)for(let x=58;x<62;x++)dot(x,y,255,255,255);
 const emblems:PdfBox[]=[],cutouts:PdfBox[]=[];expect(separateEmblems(data,w,h,1,emblems,cutouts)).toBe(true);
 const decisions=[...graphicRegions(data,w,h,[],1,0,{width:w,height:h},emblems).filter(r=>r.uncertain).map(r=>r.box),...cutouts];
 const masked=(x:number,y:number)=>decisions.some(b=>x>=b.x0&&x<b.x1&&y>=b.y0&&y<b.y1);
 for(let x=42;x<91;x++)expect(data[4*((70+Math.round(7*Math.sin(x/8)))*w+x)]).toBe(121);
 expect(masked(60,42)).toBe(true);expect(masked(85,42)).toBe(false);
});
it('ein einzelnes Binnenzeichen ist ohne OCR-Beleg keine automatische Textmaske',()=>{
 const w=126,h=126,rgba=new Uint8ClampedArray(w*h*4).fill(255),points:number[]=[];
 for(let y=8;y<118;y++)for(let x=8;x<118;x++)if(Math.hypot(x-63,y-63)<48)rgba.set([40,160,176,255],4*(y*w+x));
 for(let y=51;y<75;y++)for(let x=51;x<=75;x++)if(x===51||x===75||y===63){points.push(y*w+x);rgba.set([20,80,88,255],4*(y*w+x));}
 const emblems:PdfBox[]=[],holes:PdfBox[]=[];separateEmblems(rgba,w,h,1,emblems,holes);
 const boxes=[...holes,...graphicRegions(rgba,w,h,[],1,0,{width:w,height:h},emblems).filter(r=>r.uncertain).map(r=>r.box)];
 expect(boxes).toHaveLength(0);expect(points.every(p=>rgba[p*4]===20)).toBe(true);
});

it('erhält den Tabellenkopf und eine nicht textähnliche Einzelspur',()=>{
 const width=390,height=120,pixels=new Uint8ClampedArray(width*height*4).fill(255),points:number[]=[];
 for(let y=35;y<75;y++)for(let x=20;x<367;x++){
  const t=(x-20)/346;pixels.set([Math.round(191+40*t),Math.round(212+26*t),Math.round(207+25*t),255],4*(y*width+x));
 }
 for(let x=115;x<141;x++){
  const y=52+Math.round(5*Math.sin(x*.33));pixels.set([151,113,72,255],4*(y*width+x));points.push(y*width+x);
 }
 const boxes=graphicRegions(pixels,width,height,[],1,0,{width,height}).filter(r=>r.uncertain).map(r=>r.box);
 const covered=(x:number,y:number)=>boxes.some(b=>x>=b.x0&&x<b.x1&&y>=b.y0&&y<b.y1);
 expect(boxes).toHaveLength(0);
 for(const x of [44,173,256,322])for(const y of [41,57,69])expect(covered(x,y)).toBe(false);
});
it('schützt einen mehrfarbigen Code mit wechselnden Druckfarben',()=>{
 const w=150,h=100,pixels=new Uint8ClampedArray(4*w*h).fill(255);
 const colors=[[0,255,255],[255,0,255],[255,255,0]];
 for(let n=0;n<8;n++)for(let y=10;y<90;y++)for(let k=0;k<3;k++)pixels.set([...colors[n%3]!,255],4*(y*w+20+6*n+k));
 const rs=graphicRegions(pixels,w,h,[],1,0,{width:w,height:h});
 expect(rs.some(r=>r.uncertain&&r.box.x0<=20&&r.box.x1>=65&&r.box.y0<=10&&r.box.y1>=90)).toBe(true);
});
it('behält eine große Ziffer als Grafikobjekt, ohne ihre Pixel zu verändern',()=>{
 const w=260,h=170,pixels=new Uint8ClampedArray(4*w*h).fill(255),points:number[]=[];
 for(let y=10;y<152;y++)for(let x=10;x<245;x++)pixels.set([182+.2*x,190+.15*x,192+.15*x,255],4*(y*w+x));
 for(const [l,t,r,b] of [[63,39,117,45],[111,42,117,82],[63,79,117,85],[63,82,69,120],[63,117,117,123]]){
  for(let y=t!;y<b!;y++)for(let x=l!;x<r!;x++){
   const v=.5*(x-63)+.6*(y-39);pixels.set([24+v,34+v,42+v,255],4*(y*w+x));points.push(y*w+x);
  }
 }
 const rs=graphicRegions(pixels,w,h,[],1,0,{width:w,height:h}).filter(r=>r.uncertain);
 expect(rs).toHaveLength(0);expect(points.every(p=>pixels[p*4]!<150)).toBe(true);
});

it('lässt die gedruckte Rechnungstabelle außerhalb lokaler Resttinte sichtbar',async()=>{
 const {MuPdfEngine}=await import('../pdf/mupdf-engine'),{readFile}=await import('node:fs/promises');
 const doc=new MuPdfEngine().open(await readFile('fixtures/business/invoice.pdf'));
 try{
  const scale=3,frame=doc.renderPixels!(0,scale),rgba=new Uint8ClampedArray(frame.width*frame.height*4).fill(255);
  for(let i=0;i<frame.width*frame.height;i++)rgba.set(frame.rgb.subarray(3*i,3*i+3),4*i);
  const source=doc.pageText(0),words=[...source.matchAll(/\S+/gu)].flatMap(m=>doc.spanBoxes(0,m.index!,m.index!+m[0].length)
   .map(box=>({box,start:m.index!,end:m.index!+m[0].length,text:m[0],line:0,confidence:100})));
  const rs=graphicRegions(rgba,frame.width,frame.height,words,scale,0,doc.pageSize(0)).filter(r=>r.uncertain);
  const affected=new Uint8Array(frame.width*frame.height);
  for(const {box:b} of rs)for(let y=Math.floor(b.y0*scale);y<Math.ceil(b.y1*scale);y++)affected.fill(1,y*frame.width+Math.floor(b.x0*scale),y*frame.width+Math.ceil(b.x1*scale));
  let difference=0,total=0;
  for(let y=224*scale;y<316*scale;y++)for(let x=39*scale;x<416*scale;x++){
   const i=y*frame.width+x;total++;if(affected[i])difference+=Math.max(frame.rgb[i*3]!,frame.rgb[i*3+1]!,frame.rgb[i*3+2]!);
  }
  expect(difference/total).toBeLessThan(7);
 }finally{doc.destroy();}
});

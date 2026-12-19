import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {MuPdfEngine} from '../pdf/mupdf-engine';
import {graphicRegions} from './graphic-regions';
it.each([0,1,2,3])('lokalisiert ungeklärten Grafiktext im Messfall %s auch ohne OCR',async page=>{
 const doc=new MuPdfEngine().open(await readFile('fixtures/business/graphic-text-probes.pdf'));
 try{
  const f=doc.renderPixels!(page,3),data=new Uint8ClampedArray(f.width*f.height*4).fill(255);
  for(let i=0;i<f.width*f.height;i++)data.set(f.rgb.subarray(3*i,3*i+3),4*i);
  const rows=graphicRegions(data,f.width,f.height,[],3,page,doc.pageSize(page));
  expect(rows.some(r=>r.kind==='unreadable-text'&&r.box.y0<130)).toBe(true);
 }finally{doc.destroy();}
});

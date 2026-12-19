import type JSZip from 'jszip';
import {type GraphicChoices,masks,IMAGE_MASK_LIMIT} from '../graphics/review';
import {type WordImage,type AxisPosition,imageRegion,DOCX_LIMITS as L,assertDocx} from './types';
import {encodePixels} from './media';
import {WP,A,PIC} from './pictures';
export function outputMedia(zip:JSZip,image:WordImage,choices:GraphicChoices){
 const rgba=image.rgba.slice();
 for(let i=0;i<rgba.length;i+=4)if(!rgba[i+3])rgba.fill(0,i,i+3);
 const boxes=masks(imageRegion(image),choices,IMAGE_MASK_LIMIT).map(b=>({x0:Math.floor(b.x0),x1:Math.ceil(b.x1),y0:Math.floor(b.y0),y1:Math.ceil(b.y1)})).sort((a,b)=>a.x0-b.x0);
 for(let y=0;y<image.height&&boxes.length;y++){
  let done=0;
  for(const b of boxes){
   if(y<b.y0||y>=b.y1||b.x1<=done)continue;
   for(let x=Math.max(b.x0,done);x<b.x1;x++){const i=4*(y*image.width+x);rgba[i]=rgba[i+1]=rgba[i+2]=0;rgba[i+3]=255;}
   done=b.x1;
  }
 }
 const png=encodePixels({...image,rgba});assertDocx(png.length<=L.part,'docxResources');
 zip.file('word/media/'+image.id+'.png',png,{createFolders:false,date:new Date('2000-01-01T00:00:00Z')});
 return png.length;
}
function position(axis:'H'|'V',p:AxisPosition){
 return `<wp:position${axis} relativeFrom="${p.relative}">${p.align?`<wp:align>${p.align}</wp:align>`:`<wp:posOffset>${p.offset}</wp:posOffset>`}</wp:position${axis}>`;
}
export function drawingXml(i:WordImage){
 const id=i.id.slice(5),a=i.anchor,tag=a?'anchor':'inline',dims=`cx="${i.cx}" cy="${i.cy}"`;
 const dist=['T','B','L','R'].map((k,j)=>`dist${k}="${i.distance[j]}"`).join(' ');
 const anchor=a?` simplePos="0" relativeHeight="${a.height}" behindDoc="${Number(a.behind)}" locked="0" layoutInCell="${Number(a.inCell)}" allowOverlap="${Number(a.overlap)}"`:'';
 const pos=a?`<wp:simplePos x="0" y="0"/>${position('H',a.x)}${position('V',a.y)}`:'';
 const wrap=a?(a.wrap==='none'?'<wp:wrapNone/>':`<wp:wrapSquare wrapText="${a.side}"/>`):'';
 return `<w:r><w:drawing xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"><wp:${tag} ${dist}${anchor}>${pos}<wp:extent ${dims}/>${wrap}<wp:docPr id="${id}" name="Image"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Image"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${i.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${dims}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:${tag}></w:drawing></w:r>`;
}

import type {BoxRedaction,PdfDocument,PdfTextRedaction} from '../pdf/engine';
import type {PageSupport} from '../pdf/page-support';
import {ocrSpanBoxes,type OcrPage} from './text';
/** Gemeinsamer Koordinaten-/Exportadapter für echte und hashgeprüft vorbereitete Analyse. */
export function wrapOcrDocument(original:PdfDocument,pages:Map<number,OcrPage>,geometry:Map<number,OcrPage>,support:readonly PageSupport[],complete:()=>boolean):PdfDocument{
  const spanBoxes = (page: number, start: number, end: number) => {
    const ocr=geometry.get(page)??pages.get(page);
    if(!ocr)return original.spanBoxes(page,start,end);
    const size=original.pageSize(page);
    return ocrSpanBoxes(ocr,start,end).map(b=>({...b,x1:Math.min(b.x1,size.width),y1:Math.min(b.y1,size.height)}));

  };
  const doc: PdfDocument = {
    pageCount: () => original.pageCount(),
    renderPixels:original.renderPixels?.bind(original),pageGeometry:original.pageGeometry?.bind(original),
    pageSize: (page) => original.pageSize(page),
    pageText: (page) => pages.get(page)?.text ?? original.pageText(page),
    imageCoverage: (page) => original.imageCoverage(page),
    renderPagePng: (page, scale) => original.renderPagePng(page, scale),
    spanBoxes,
    charIndexAt:(page,x,y)=>{
      const ocr=geometry.get(page)??pages.get(page);
      if(!ocr)return original.charIndexAt?.(page,x,y)??null;
      const w=ocr.words.find(w=>x>=w.box.x0&&x<=w.box.x1&&y>=w.box.y0&&y<=w.box.y1);
      return w?{start:w.start,end:w.end}:null;
    },
    findBoxes: (page, needle) => {
      const ocr = pages.get(page);
      if (!ocr) return original.findBoxes(page, needle);
      if (!needle.trim()) return [];
      const boxes = [];
      for (let at = ocr.text.indexOf(needle); at >= 0; at = ocr.text.indexOf(needle, at + needle.length)) boxes.push(...spanBoxes(page, at, at + needle.length));
      return boxes;
    },
    redactAndExport: (needles, boxes = [], options = {}) => {
      if (!complete()) throw new Error("PDF-Analyse ist nicht abgeschlossen");
      if (support.some((page) => !page.analysable)) throw new Error("Nicht analysierbare PDF-Seiten blockieren den Export");
      if(support.some(p=>p.raster&&!options.rasters?.has(p.page)))throw Error('missing-raster-page');
      if (!options.ranges && pages.size) throw new Error("OCR-Export benötigt genaue Fundstellen");
      const ranges: PdfTextRedaction[] = [], areas: BoxRedaction[] = [...boxes];
      for (const range of options.ranges ?? []) {
        const ocr = pages.get(range.page);
        if (!ocr) { ranges.push(range); continue; }
        if (ocr.text.slice(range.start, range.end) !== range.text) throw new Error("OCR-Treffer passt nicht zum Original");
        areas.push(...spanBoxes(range.page, range.start, range.end).map((box, index) => ({ page: range.page, box, replacement: index === 0 ? range.replacement : null })));
      }
      return original.redactAndExport(needles, areas, { ...options, ranges });
    },
    destroy: () => { pages.clear(); geometry.clear();original.destroy(); },
  };
 return doc;
}

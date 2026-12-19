import {wrapOcrDocument} from './wrapped-document';
import {appearance} from './graphic-objects';
import {separateEmblems} from './graphic-design';
import {reviewDigital} from './digital-review';
import {readUpright} from './rotation';
import {corroborateWords,graphicRegions,includeImages} from './graphic-regions';
import type { PdfBox, PdfDocument } from "../pdf/engine";
import { analysePageSupport, type PageSupport } from "../pdf/page-support";

import type { OcrClient } from "./client";
import type { Measure } from "../core/analysis-metrics";
import { OCR_MAX_PIXELS, OCR_SCALE, explainsImageInk, ocrIsReadable, ocrPage, uncoveredInk, type OcrPage } from "./text";

/** Gleiche Erkennung/Review-Pipeline; nur die lokale Text-/Koordinatenquelle ändert sich. */
export async function prepareOcrDocument(original: PdfDocument, client: OcrClient | null, signal: AbortSignal,
  hooks: { onPage?: (page: number) => void; measure?: Measure;
    ready?: (doc: PdfDocument, status: PageSupport, signal: AbortSignal) => Promise<void> } = {},
): Promise<{ doc: PdfDocument; support: PageSupport[] }> {
  const { onPage, measure } = hooks;
  const stopped = new AbortController();
  signal = AbortSignal.any([signal, stopped.signal]);
  signal.throwIfAborted();
  const supportStart = performance.now();
  const support = analysePageSupport(original);
  measure?.("support", performance.now() - supportStart, support.length);
  const pages = new Map<number, OcrPage>(), geometry=new Map<number,OcrPage>();
  let complete = false;
  const preparePage = async (status: PageSupport) => {
    if (status.analysable || !client) return;
    signal.throwIfAborted();
    onPage?.(status.page);
    const size = original.pageSize(status.page);
    if (Math.ceil(size.width * OCR_SCALE) * Math.ceil(size.height * OCR_SCALE) > OCR_MAX_PIXELS) return;
    const renderStart = performance.now();
    const png = original.renderPagePng(status.page, OCR_SCALE);
    const bitmap = await createImageBitmap(new Blob([png as unknown as BlobPart], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) { bitmap.close(); throw new Error("OCR-Bildprüfung nicht verfügbar"); }
    context.drawImage(bitmap, 0, 0); bitmap.close();
    measure?.("render", performance.now() - renderStart, canvas.width * canvas.height);
    try {
      signal.throwIfAborted();
      const ocrStart = performance.now();
      let result = ocrPage(await client.recognize(png), OCR_SCALE, canvas.width, canvas.height);
      signal.throwIfAborted();
      measure?.("ocr", performance.now() - ocrStart);
      const checkStart = performance.now();
      const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
      let digital=status.searchable?corroborateWords(original,status.page,result):null;
      if(status.rotation&&[90,180,270].includes(status.rotation)&&(status.searchable?!digital:!ocrIsReadable(result))){
        result=await readUpright(canvas,status.rotation,OCR_SCALE,client);
        signal.throwIfAborted();digital=status.searchable?corroborateWords(original,status.page,result):null;
      }
      const reviewed=status.searchable?await reviewDigital(original,status.page,result,canvas,pixels,client,!!status.hiddenText,signal):null;
      const matches=!status.searchable||reviewed!==null;
      const words=reviewed?.words??digital??result.words;
      const readable=status.searchable?matches&&words.length>0:ocrIsReadable(result);
      const localScan=!status.searchable&&words.some(w=>w.confidence>=55&&/[\p{L}\p{N}]/u.test(w.text));
      // Auf Scans sind lokalisierte unbekannte Zeichnungen prüfbar. Bekannte Gestaltung
      // und Bilder auf Digitaltextseiten bleiben sichtbar und können manuell markiert werden.
      const missing=uncoveredInk(pixels,canvas.width,canvas.height,result,OCR_SCALE);
      const emblems:PdfBox[]=[],cutouts:PdfBox[]=[];
      separateEmblems(pixels,canvas.width,canvas.height,OCR_SCALE,emblems,cutouts);
      const nativeEnd=status.searchable?original.pageText(status.page).length:0;
      const explained=words.filter(w=>w.end<=nativeEnd||explainsImageInk(w)).map(w=>w.end<=nativeEnd?{...w,confidence:100}:w);
      const graphics=graphicRegions(pixels,canvas.width,canvas.height,explained,OCR_SCALE,status.page,size,emblems,status.searchable?[]:result.words,cutouts);

      includeImages(graphics,status.images??[],size,status.page);
      if(localScan&&!readable)for(const w of words.filter(w=>w.confidence<55))graphics.push({id:'p'+status.page+'w'+w.start,box:w.box,uncertain:true});
      graphics.push(...reviewed?.regions??[]);
      const originalPixels=context.getImageData(0,0,canvas.width,canvas.height).data;
      for(const r of graphics){r.kind??=r.uncertain?'unreadable-text':'graphic';if(r.optional)r.appearance=appearance(originalPixels,canvas.width,canvas.height,r.box,OCR_SCALE);}
      const unresolved=graphics.filter(r=>!r.optional);
      const geometryLimit=unresolved.some(({box})=>(box.x1-box.x0)*(box.y1-box.y0)>size.width*size.height*.90)||(!status.searchable&&!readable&&!localScan&&unresolved.length>128);
      const analysable=!status.unsafe&&!geometryLimit&&matches&&(readable||localScan||(!status.searchable&&!result.words.length));
      measure?.("image-check",performance.now()-checkStart);
      const candidate=reviewed?.text??(status.searchable?original.pageText(status.page):result.text);
      if(!status.searchable||reviewed)pages.set(status.page,{...result,text:candidate,words});
      if(analysable)geometry.set(status.page,{...result,text:candidate,words});

      support[status.page]={...status,raster:true,graphics,visibleWords:analysable?words:[],characters:candidate.trim().length,analysable,
        ocr:{confidence:result.confidence,uncoveredPixels:missing,...(!analysable?{reason:!matches?'text-layer-mismatch' as const:status.annotationOnly?'unrecognized-image' as const:status.unsafe||geometryLimit?'geometry' as const:'low-confidence' as const}:{})}};
    } finally { canvas.width = canvas.height = 0; }
  };
  const doc=wrapOcrDocument(original,pages,geometry,support,()=>complete);
  // Ein OCR-Worker bereitet höchstens Seite n+1 vor, während die bestehenden
  // NER-Worker Seite n analysieren. Keine Modellkopie, kein Dokument-Promise.all.
  let detection = Promise.resolve();
  const abortOcr = () => { if (client?.busy) client.terminate(); };
  signal.addEventListener("abort", abortOcr, { once: true });
  try {
    for (const status of support) {
      signal.throwIfAborted();
      await preparePage(status);
      await detection;
      signal.throwIfAborted();
      detection = hooks.ready?.(doc, support[status.page]!, signal) ?? Promise.resolve();
      // Fehler sofort behandeln, auch wenn gerade die nächste OCR-Seite läuft.
      void detection.catch((error: unknown) => stopped.abort(error));
    }
    await detection;
    signal.throwIfAborted();
    signal.throwIfAborted();complete=true;
    return {doc,support};
  } catch (error) {
    stopped.abort(error);
    await detection.catch(() => {});
    pages.clear();
    throw signal.reason ?? error;
  } finally { signal.removeEventListener("abort", abortOcr); }
}

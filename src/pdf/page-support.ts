/** Ohne eigene OCR sind nur reine Textseiten analysierbar. Auch ein kleines
 * Signaturbild kann vertrauliche Inhalte tragen. OCR ergänzt diesen Basisstatus. */
import type {GraphicRegion} from '../graphics/review';
import type { PdfBox, PdfDocument } from "./engine";

export interface PageSupport {
  readonly page: number;
  /** Has an extractable text layer at all. */
  readonly searchable: boolean;
  readonly characters: number;
  /** Fraction (0..1) of the page covered by raster images. */
  readonly imageCoverage: number;
  /** Can we honestly analyse this page? False → the export blocks on it. */
  readonly analysable: boolean;
  readonly visibleWords?:{start:number;end:number;box:PdfBox}[];
  readonly images?:PdfBox[];
  readonly hiddenText?:boolean;
  readonly rotation?:number;
  readonly raster?:boolean;
  readonly graphics?:GraphicRegion[];
  readonly annotation?:boolean;
  readonly annotationOnly?:boolean;
  readonly unsafe?:boolean;
  readonly ocr?: { confidence: number; uncoveredPixels: number;
    reason?: "text-layer-mismatch" | "unrecognized-image" | "low-confidence" | "geometry" };
}

export function isPageSearchable(pageText: string): boolean {
  return pageText.trim().length > 0;
}

/** Basisstatus vor der OCR, keine Freigabe durch eine beliebige Textschicht. */
export function isPageAnalysable(pageText: string, imageCoverage: number): boolean {
  return isPageSearchable(pageText) && imageCoverage === 0;
}

export function analysePageSupport(doc: PdfDocument): PageSupport[] {
  const pages: PageSupport[] = [];
  for (let page = 0; page < doc.pageCount(); page++) {
    const text = doc.pageText(page);
    const imageCoverage = doc.imageCoverage(page);
    const art=doc.pageArtwork?.(page);
    pages.push({
      raster:Boolean(art?.painted||imageCoverage>0||!text.trim()), unsafe:art?.unsafe,hiddenText:art?.hiddenText,annotation:art?.annotation,annotationOnly:art?.annotationOnly,images:art?.images,rotation:art?.rotation,
      page,
      searchable: isPageSearchable(text),
      characters: text.trim().length,
      imageCoverage,
      analysable: isPageAnalysable(text, imageCoverage) && !art?.painted && !art?.unsafe,
    });
  }
  if(doc.safeMixedText)for(const p of pages){
    if(!p.raster&&!doc.safeMixedText(p.page))pages[p.page]={...p,raster:true,analysable:false};
  }
  return pages;
}

/** Pages that block the export because we cannot honestly analyse them. */
export function unsupportedPages(support: readonly PageSupport[]): number[] {
  return support.filter((p) => !p.analysable).map((p) => p.page);
}

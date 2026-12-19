/** Gemeinsamer PDF-Vertrag für MuPDF und den lokalen OCR-Text-/Koordinatenpfad. */

/** A user-drawn area to remove, in PDF user space. Unlike a text needle this
 *  also takes out images, signatures, stamps and line art underneath it. */
export interface BoxRedaction {
  readonly page: number;
  readonly box: PdfBox;
  /** Nur UI-Gruppierung bewusst übertragener Bereiche; keine Exportsemantik. */
  readonly groupId?:string;
  /** OCR-Platzhalter erst nach echter Pixelentfernung einsetzen. */
  readonly replacement?: string | null;
}

export interface RasterFrame {width:number;height:number;rgb:Uint8Array}
export interface RedactionOptions {
  readonly rasters?: ReadonlyMap<number,RasterFrame>;
  /** Explizite Vorkommen statt globaler Textsuche; leer bedeutet keine Textentfernung. */
  readonly ranges?: readonly PdfTextRedaction[];
  /** Text to place where the needle stood — the pseudonym ("PERSON-A") or the
   *  semantic placeholder ("[PERSON]"). Return null to leave the area empty,
   *  which is what the blacked-out output mode wants. */
  readonly replacementFor?: (needle: string) => string | null;
  /** Draw black marks over everything that was removed (output mode 3).
   *  The content is gone either way — this only controls the visible result. */
  readonly blackBoxes?: boolean;
}

export interface PdfTextRedaction {
  readonly page: number;
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly replacement: string | null;
}

export interface PdfRedactionResult {
  readonly bytes: Uint8Array;
  /** Number of on-page redaction boxes applied (metadata scrub not counted). */
  readonly redactionCount: number;
}

/** Axis-aligned box in PDF user space (origin top-left, as MuPDF reports it). */
export interface PdfBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface PdfDocument {
  pageCount(): number;
  pageArtwork?(index:number):{painted:boolean;unsafe:boolean;annotation?:boolean;annotationOnly?:boolean;hiddenText?:boolean;images:PdfBox[];rotation:number};
  renderWithoutText?(index:number,scale:number):RasterFrame;
  safeMixedText?(index:number):boolean;
  pageGeometry?(index:number):{media:number[];crop:number[];rotation:number};
  renderPixels?(index:number,scale:number):RasterFrame;
  /** Plain text of one page (0-indexed), for detection. */
  pageText(pageIndex: number): string;
  /** Page dimensions in PDF user space — needed to scale highlight overlays. */
  pageSize(pageIndex: number): { width: number; height: number };
  /** Fraction (0..1) of the page area covered by raster images. A high value
   *  means the page is substantially a scan whose content the text layer cannot
   *  be trusted to represent — such pages block until OCR exists (PLAN.md §11). */
  imageCoverage(pageIndex: number): number;
  /** Boxes of every literal occurrence of `needle` on the page (for highlighting). */
  findBoxes(pageIndex: number, needle: string): PdfBox[];
  /** Zeichenpositionen aus pageText; mehrdeutige/ungültige Zuordnung ist ein Fehler. */
  spanBoxes(pageIndex: number, start: number, end: number): PdfBox[];
  /** Textindex unter dem Zeiger; OCR liefert stets ein ganzes Wort. */
  charIndexAt?(pageIndex:number,x:number,y:number):{start:number;end:number}|null;
  /** Render a page to PNG bytes at `scale`. Rendering with the SAME engine that
   *  produced the coordinates keeps highlights and image pixel-consistent, and
   *  keeps the preview free of any asset fetching. */
  renderPagePng(pageIndex: number, scale: number): Uint8Array;
  /** TRUE redaction of every literal occurrence of each needle across all pages
   *  (content removed, not overlaid) plus any user-drawn boxes, plus a
   *  document-metadata scrub. Returns new bytes; never mutates the input file. */
  redactAndExport(
    needles: readonly string[],
    boxes?: readonly BoxRedaction[],
    options?: RedactionOptions,
  ): PdfRedactionResult;
  /** Free native/WASM memory. */
  destroy(): void;
}

export interface PdfEngine {
  readonly name: string;
  open(bytes: Uint8Array): PdfDocument;
}

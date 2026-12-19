/** Lokale MuPDF-Engine (AGPL); Lizenzentscheidung siehe docs/decisions/004. */
import * as mupdf from "mupdf";
// Parsermeldungen koennen Dokumentinhalte enthalten; Fehler werden strukturiert im UI behandelt.
mupdf.setLog({warning(){},error(){}});
import {characterMap,characterBoxes,characterAt} from './character-map';
import {plainTextCommands} from './native-commands';
import {safeMixedFontResources,safeContentStreams,insertNative} from "./native-page";
import {insertRaster} from "./raster-page";
import { scrubDocumentSurfaces, stripForeignAnnotations } from "./scrub";
import type {
  BoxRedaction,
  PdfBox,
  PdfDocument,
  PdfEngine,
  PdfRedactionResult,
  RedactionOptions,
} from "./engine";

function quadToRect(q: mupdf.Quad): mupdf.Rect {
  const xs = [q[0], q[2], q[4], q[6]];
  const ys = [q[1], q[3], q[5], q[7]];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

class MuPdfDocument implements PdfDocument {
  private readonly doc: mupdf.PDFDocument;
  /** Pristine input, kept so every export starts from the original. */
  private readonly original: Uint8Array;

  private readonly coordinates=new Map<number,ReturnType<typeof characterMap>>();

  constructor(bytes: Uint8Array) {
    this.original = new Uint8Array(bytes);
    this.doc = mupdf.Document.openDocument(
      this.original,
      "application/pdf",
    ) as mupdf.PDFDocument;
  }

  pageCount(): number {
    return this.doc.countPages();
  }

  pageText(pageIndex: number): string {
    const page = this.doc.loadPage(pageIndex);
    const stext = page.toStructuredText("preserve-whitespace");
    const text = stext.asText();
    stext.destroy();
    page.destroy();
    return text;
  }

  pageSize(pageIndex: number): { width: number; height: number } {
    const page = this.doc.loadPage(pageIndex);
    const [x0, y0, x1, y1] = page.getBounds();
    page.destroy();
    return { width: x1 - x0, height: y1 - y0 };
  }

  pageArtwork(index:number){
    const page=this.doc.loadPage(index);
    const res=this.doc.findPage(index).getInheritable('Resources');
    // Schattierungen über das Ressourceninventar erkennen, ohne geliehene Shade-Zeiger
    // durch den JS-Device zu übernehmen. Auch Form-/Musterressourcen bleiben konservativ.
    let painted=['Shading','Pattern','XObject','ExtGState'].some(k=>!res.get(k).isNull());
    let hiddenText=false;
    const mark=()=>{painted=true;};
    const images:PdfBox[]=[],bounds=page.getBounds();
    const image=(_img:mupdf.Image,ctm:mupdf.Matrix)=>{
      painted=true;const [x0,y0,x1,y1]=mupdf.Rect.transform([0,0,1,1],ctm);
      if(images.length<130)images.push({x0,y0,x1,y1});
    };
    const device=new mupdf.Device({fillPath:mark,strokePath:mark,fillImage:image,fillImageMask:image,
      ignoreText(){mark();hiddenText=true;},clipText(){mark();hiddenText=true;},clipStrokeText(){mark();hiddenText=true;},clipImageMask:mark,
      fillText(text,matrix,space,color,alpha){
        const ink=text.getBounds(null as unknown as mupdf.StrokeState,matrix);
        if(ink[2]-ink[0]<1||ink[3]-ink[1]<1||ink[0]<bounds[0]||ink[1]<bounds[1]||ink[2]>bounds[2]||ink[3]>bounds[3])mark();
        if(alpha===0)hiddenText=true;
        const known=space.getName()==='DeviceGray'||space.getName()==='DeviceRGB';
        if(!known||alpha!==1||color.some(v=>!Number.isFinite(v)||v<0||v>1)||color.every(v=>v>.80))mark();
      },
      strokeText:mark,clipPath:mark,clipStrokePath:mark,beginGroup:mark,
      beginMask:mark,beginLayer:mark});
    try{
      page.runPageContents(device,mupdf.Matrix.identity);device.close();
      const obj=this.doc.findPage(index),unit=obj.getInheritable('UserUnit'),rotation=obj.getInheritable('Rotate');
      const annotation=page.getWidgets().length>0||page.getAnnotations().some(a=>(a.getFlags()&(1|2|32))===0);
      if(!painted&&(!safeContentStreams(obj.get('Contents'))||!plainTextCommands(obj)))painted=true;
      const invalidGeometry=(!unit.isNull()&&unit.asNumber()!==1)||(!rotation.isNull()&&![0,90,180,270].includes(rotation.asNumber()));
      return {painted:painted||annotation,annotation,annotationOnly:annotation&&!invalidGeometry,unsafe:annotation||invalidGeometry,hiddenText,images,rotation:rotation.asNumber()||0};
    }finally{device.destroy();page.destroy();}
  }

  safeMixedText(index:number){
    const page=this.doc.findPage(index);
    try{return safeMixedFontResources(page.getInheritable("Resources"))&&safeContentStreams(page.get("Contents"));}finally{page.destroy();}
  }

  pageGeometry(index:number){
    const obj=this.doc.findPage(index);
    try{
      const media=obj.getInheritable('MediaBox').asJS() as number[],crop=obj.getInheritable('CropBox').asJS() as number[]|null;
      return {media,crop:crop??media,rotation:obj.getInheritable('Rotate').asNumber()||0};
    }finally{obj.destroy();}
  }
  renderPixels(index:number,scale:number){
    const page=this.doc.loadPage(index);
    try{
      const pix=page.toPixmap(mupdf.Matrix.scale(scale,scale),mupdf.ColorSpace.DeviceRGB,false,false);
      try{
        if(pix.getX()!==0||pix.getY()!==0||pix.getStride()!==pix.getWidth()*3)throw Error('raster-origin');
        return {width:pix.getWidth(),height:pix.getHeight(),rgb:new Uint8Array(pix.getPixels())};
      }finally{pix.destroy();}
    }finally{page.destroy();}
  }

  // Gegenbild ohne Text, aber mit denselben Bildern und Linien: Nur tatsächlich gemalte
  // Glyphen verändern Pixel. Ein homogener Briefkopf ist kein Sichtbarkeitsnachweis.
  renderWithoutText(index:number,scale:number){
    const copy=mupdf.Document.openDocument(this.original,'application/pdf') as mupdf.PDFDocument;
    try{
      const page=copy.loadPage(index);
      try{
        const mark=page.createAnnotation('Redact');
        try{mark.setRect(page.getBounds());}finally{mark.destroy();}
        page.applyRedactions(false,mupdf.PDFPage.REDACT_IMAGE_NONE,mupdf.PDFPage.REDACT_LINE_ART_NONE,mupdf.PDFPage.REDACT_TEXT_REMOVE);
        const pix=page.toPixmap(mupdf.Matrix.scale(scale,scale),mupdf.ColorSpace.DeviceRGB,false,false);
        try{return {width:pix.getWidth(),height:pix.getHeight(),rgb:new Uint8Array(pix.getPixels())};}finally{pix.destroy();}
      }finally{page.destroy();}
    }finally{copy.destroy();}
  }

  imageCoverage(pageIndex: number): number {
    const page = this.doc.loadPage(pageIndex);
    const [x0, y0, x1, y1] = page.getBounds();
    const pageArea = Math.max((x1 - x0) * (y1 - y0), 1);
    const stext = page.toStructuredText("preserve-images");
    const json = JSON.parse(stext.asJSON()) as {
      blocks?: { type?: string; bbox?: { x: number; y: number; w: number; h: number } }[];
    };
    // Sum image-block areas. Overlapping images could over-count, so clamp to 1;
    // the decision only needs "is the page substantially a raster image".
    let imageArea = 0;
    for (const block of json.blocks ?? []) {
      if (block.type === "image" && block.bbox) imageArea += block.bbox.w * block.bbox.h;
    }
    stext.destroy();
    page.destroy();
    return Math.min(imageArea / pageArea, 1);
  }

  findBoxes(pageIndex: number, needle: string): PdfBox[] {
    if (!needle.trim()) return [];
    const page = this.doc.loadPage(pageIndex);
    const boxes: PdfBox[] = [];
    for (const hit of page.search(needle)) {
      for (const quad of hit) {
        const [x0, y0, x1, y1] = quadToRect(quad);
        boxes.push({ x0, y0, x1, y1 });
      }
    }
    page.destroy();
    return boxes;
  }

  private coordinateMap(pageIndex:number){
    let map=this.coordinates.get(pageIndex);
    if(!map){
      const page=this.doc.loadPage(pageIndex);
      try{map=characterMap(page);}finally{page.destroy();}
      if(this.coordinates.size>=2)this.coordinates.delete(this.coordinates.keys().next().value!);
      this.coordinates.set(pageIndex,map);
    }
    return map;
  }
  spanBoxes(pageIndex:number,start:number,end:number):PdfBox[]{
    return characterBoxes(this.coordinateMap(pageIndex),start,end);
  }
  charIndexAt(pageIndex:number,x:number,y:number){
    return characterAt(this.coordinateMap(pageIndex),x,y);
  }

  renderPagePng(pageIndex: number, scale: number): Uint8Array {
    const page = this.doc.loadPage(pageIndex);
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(scale, scale),
      mupdf.ColorSpace.DeviceRGB,
      false, true,
    );
    const png = new Uint8Array(pixmap.asPNG());
    pixmap.destroy();
    page.destroy();
    return png;
  }

  redactAndExport(
    needles: readonly string[],
    boxes: readonly BoxRedaction[] = [],
    options: RedactionOptions = {},
  ): PdfRedactionResult {
    // Defence in depth: a one-character needle matches inside nearly every
    // word and would redact the whole page. Detection filters these out too,
    // but the destructive step must not depend on that.
    const clean = needles.filter((n) => n.trim().length > 1);
    const { replacementFor, blackBoxes = false } = options;
    if (options.ranges?.some((range) => !Number.isInteger(range.page) || range.page < 0 || range.page >= this.pageCount())) {
      throw new Error("Ungültige PDF-Seite für Textentfernung");
    }
    let redactionCount = 0;
    let placedText = false;

    // applyRedactions mutates the document it runs on. Work on a private copy
    // so the opened document stays reviewable, repeated exports do not compound
    // and a live "result" preview cannot destroy the working state.
    const working = mupdf.Document.openDocument(
      this.original,
      "application/pdf",
    ) as mupdf.PDFDocument;

    try {
    for (let i = 0; i < working.countPages(); i++) {
      if(options.rasters?.has(i))continue;
      const page = working.loadPage(i);
      try {
      let marked = 0;
      /** Where a replacement label has to be written after the content is gone. */
      const labels: { rect: mupdf.Rect; text: string }[] = [];

      for (const needle of options.ranges ? [] : clean) {
        const replacement = replacementFor?.(needle) ?? null;
        for (const hit of page.search(needle)) {
          for (const quad of hit) {
            const rect = quadToRect(quad);
            const annot = page.createAnnotation("Redact");
            annot.setRect(rect);
            annot.destroy();
            marked++;
            if (replacement) labels.push({ rect, text: replacement });
          }
        }
      }
      for (const range of options.ranges ?? []) {
        if (range.page !== i) continue;
        if (this.pageText(i).slice(range.start, range.end) !== range.text) throw new Error("PDF-Treffer passt nicht zum Original");
        const rangeBoxes = this.spanBoxes(i, range.start, range.end);
        for (const box of rangeBoxes) {
          const rect: mupdf.Rect = [box.x0, box.y0, box.x1, box.y1];
          const annot = page.createAnnotation("Redact");
          annot.setRect(rect);
          annot.destroy();
          marked++;
        }
        if (range.replacement) {
          const first = rangeBoxes[0]!;
          labels.push({ rect: [first.x0, first.y0, first.x1, first.y1], text: range.replacement });
        }
      }
      for (const { page: pageIndex, box, replacement } of boxes) {
        if (pageIndex !== i) continue;
        const annot = page.createAnnotation("Redact");
        annot.setRect([box.x0, box.y0, box.x1, box.y1]);
        annot.destroy();
        marked++;
        if (replacement) labels.push({ rect: [box.x0, box.y0, box.x1, box.y1], text: replacement });
      }
      if (marked > 0) {
        // Explicit methods rather than defaults: image PIXELS and line-art
        // REMOVE_IF_TOUCHED are what make a drawn box take out a signature,
        // stamp or scanned graphic — not just the text above it.
        page.applyRedactions(
          blackBoxes,
          mupdf.PDFPage.REDACT_IMAGE_PIXELS,
          mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_TOUCHED,
          mupdf.PDFPage.REDACT_TEXT_REMOVE,
        );
        redactionCount += marked;
      }

      // Remove foreign markup annotations (sticky notes, free-text comments,
      // stamps, file attachments) NOW — before this product adds its own
      // FreeText placeholders below. Doing it after would risk baking a comment
      // into the visible page instead of removing it (PLAN.md §11).
      stripForeignAnnotations(page);

      // Only AFTER the original content is gone: write the placeholder. MuPDF
      // ignores a Redact annotation's /OverlayText, so the label goes in as a
      // FreeText annotation and is baked into the page content below — that is
      // what makes it real, extractable text rather than a floating note.
      for (const { rect, text } of labels) {
        const label = page.createAnnotation("FreeText");
        const height = Math.max(rect[3] - rect[1], 8);
        const size = Math.min(Math.max(height * 0.8, 6), 11);
        label.setRect([rect[0], rect[1] - 1, rect[0] + text.length * size * 0.62 + 6, rect[3] + 2]);
        try {
          label.setDefaultAppearance("Helv", size, [0, 0, 0]);
        } catch {
          /* font defaults are fine if this build rejects the call */
        }
        label.setContents(text);
        label.destroy();
        placedText = true;
      }
      } finally { page.destroy(); }
    }

    // Flatten the placeholder annotations into the page content stream, so the
    // labels survive as ordinary text instead of removable annotations. At this
    // point the only annotations left are our own placeholders (foreign ones
    // were stripped per page above), so this bakes nothing it should not.
    if (placedText) working.bake(true, false);

    // Scrub the hidden surfaces a text/box redaction never reaches: XMP,
    // embedded files, form values, active content, outlines (PLAN.md §11).
    scrubDocumentSurfaces(working);

    // Auch benutzerdefinierte Info-Schlüssel und alte Dokument-IDs entfernen.
    working.getTrailer().delete("Info");
    working.getTrailer().delete("ID");

    // Non-incremental, garbage-collected, sanitized save: ensures the removed
    // content is not left recoverable as orphaned objects.
    // Der Community-Dienst übergibt auch bei reinen Textdokumenten eine Seitenkarte.
    // Jede freigegebene Datei wird so aus neuen PDF-Objekten zusammengesetzt.
    if(options.rasters){
      const cleanDoc=new mupdf.PDFDocument(),native=new mupdf.PDFDocument();
      let cleaned:mupdf.PDFDocument|undefined;
      try{
        for(let i=0;i<working.countPages();i++)if(!options.rasters.has(i))native.graftPage(-1,working,i);
        if(native.countPages()){
          const stream=native.saveToBuffer("garbage=compact,clean=yes,sanitize=yes");
          try{cleaned=mupdf.Document.openDocument(stream,"application/pdf") as mupdf.PDFDocument;}finally{stream.destroy();}
        }
        let nextNative=0;
        for(let i=0;i<working.countPages();i++){
          const raster=options.rasters.get(i);
          if(raster)insertRaster(cleanDoc,this.doc,i,raster);
          else insertNative(cleanDoc,cleaned!,nextNative++);
        }
        cleanDoc.getTrailer().get('Root').delete('Info');
        const saved=cleanDoc.saveToBuffer("garbage=compact");
        try{return {bytes:new Uint8Array(saved.asUint8Array()),redactionCount};}finally{saved.destroy();}
      }finally{cleaned?.destroy();native.destroy();cleanDoc.destroy();}
    }
    const buffer = working.saveToBuffer("garbage=compact,sanitize=yes");
    try { return { bytes: new Uint8Array(buffer.asUint8Array()), redactionCount }; }
    finally { buffer.destroy(); }
    } finally { working.destroy(); }
  }

  destroy(): void {
    this.coordinates.clear();this.doc.destroy();
  }
}

export class MuPdfEngine implements PdfEngine {
  readonly name = "mupdf";
  open(bytes: Uint8Array): PdfDocument {
    return new MuPdfDocument(bytes);
  }
}

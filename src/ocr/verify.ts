import * as pdfjs from "pdfjs-dist";
import {PdfCheckError} from '../export/verify';
import type { PdfBox } from "../pdf/engine";
import type { OcrClient } from "./client";
import { OCR_SCALE, ocrPage, type OcrPage } from "./text";

// Ein gleichlautendes Wort in einem anderen Absatz darf sichtbar bleiben. Der
// RGB-/Objektprüfer kontrolliert separat die vollständigen Pixel jeder Bildseite.
export function checkRasterWords(result:OcrPage,regions:readonly {text:string;box:PdfBox}[]){
 const tokens=result.words.flatMap(w=>[...w.text.replace(/\s+/gu,'')].map(letter=>({letter,box:w.box})));
 const joined=tokens.map(t=>t.letter).join('');
 for(const text of new Set(regions.map(r=>r.text).filter(Boolean))){
  const needle=text.replace(/\s+/gu,'');if(!needle)continue;
  const boxes=regions.filter(r=>r.text===text).map(r=>r.box);
  for(let i=joined.indexOf(needle);i>=0;i=joined.indexOf(needle,i+1)){
   // Indizes im Text sind UTF-16-Indizes, ebenso wie die Auswahl des Editors.
   const start=[...joined.slice(0,i)].length,end=start+[...needle].length;
   if(tokens.slice(start,end).some(({box:w})=>boxes.some(b=>(w.x0+w.x1)/2>=b.x0&&(w.x0+w.x1)/2<=b.x1&&(w.y0+w.y1)/2>=b.y0&&(w.y0+w.y1)/2<=b.y1)))throw Error('remaining-image');
  }
 }
}

/** Zweite PDF-Engine, erneut gerendert: Bildpixel UND erneute OCR prüfen.
 * Ersatztext wird nur für die Pixelkontrolle ausgeblendet, nicht im Export.
 * Fehlende Parser-/Renderdaten sind Fehler, nie ein sauberer Prüfbericht. */
export async function verifyOcrExport(bytes: Uint8Array, worker: pdfjs.PDFWorker, ocr: OcrClient, pages: readonly number[],
  regions: readonly { page: number; text: string; box: PdfBox }[], needles: readonly string[], allowedText: string, signal: AbortSignal, rebuilt=false): Promise<void> {
  const task = pdfjs.getDocument({ data: bytes.slice(), worker, useSystemFonts: true, verbosity: 0, stopAtErrors: true, useWasm: false });
  try {
    const doc = await task.promise;
    let text = "";
    for (const index of pages) {
      signal.throwIfAborted();
      try {const page = await doc.getPage(index + 1);
      const viewport = page.getViewport({ scale: OCR_SCALE });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      try {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Unabhängige Bildkontrolle nicht verfügbar");
        // Für neu gebaute Seiten ist der PNG/RGB-Sollvergleich inklusive Rohbild in
        // beiden PDF-Engines bereits erfolgt. Native Bildredaktionen ersetzen Pixel durch Weiß.
        if(!rebuilt){
        const ops = await page.getOperatorList();
        // Nur die Rasterinhalte prüfen: Vektorrechtecke/Schrift dürfen ein noch
        // vorhandenes Bild NICHT verdecken und so die Nachkontrolle täuschen.
        const coversImages = new Set([pdfjs.OPS.showText, pdfjs.OPS.showSpacedText, pdfjs.OPS.nextLineShowText, pdfjs.OPS.nextLineSetSpacingShowText,
          pdfjs.OPS.fill, pdfjs.OPS.eoFill, pdfjs.OPS.stroke, pdfjs.OPS.closeStroke, pdfjs.OPS.fillStroke, pdfjs.OPS.eoFillStroke,
          pdfjs.OPS.closeFillStroke, pdfjs.OPS.closeEOFillStroke, pdfjs.OPS.shadingFill, pdfjs.OPS.constructPath, pdfjs.OPS.clip, pdfjs.OPS.eoClip]);
        await page.render({ canvas, viewport, operationsFilter: (operation) => !coversImages.has(ops.fnArray[operation]!) }).promise;
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (const region of regions.filter((entry) => entry.page === index)) {
          const { box } = region;
          const x0 = Math.max(0, Math.ceil(box.x0 * OCR_SCALE) + 1), x1 = Math.min(canvas.width, Math.floor(box.x1 * OCR_SCALE) - 1);
          const y0 = Math.max(0, Math.ceil(box.y0 * OCR_SCALE) + 1), y1 = Math.min(canvas.height, Math.floor(box.y1 * OCR_SCALE) - 1);
          if (x1 <= x0 || y1 <= y0) throw new Error("Bildbereich nicht unabhängig prüfbar");
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const i = (y * canvas.width + x) * 4;
            const valid = Math.min(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) > 235;
            if (!valid) throw new Error("remaining-image");
          }
        }
        }
        await page.render({ canvas, viewport }).promise;
        signal.throwIfAborted();
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("OCR-Nachkontrolle fehlgeschlagen"))));
        const parsed = ocrPage(await ocr.recognize(new Uint8Array(await blob.arrayBuffer())), OCR_SCALE, canvas.width, canvas.height);
        signal.throwIfAborted();
        if(rebuilt)checkRasterWords(parsed,regions.filter(r=>r.page===index));
        else text += parsed.text + "\n";
      } finally { canvas.width = canvas.height = 0; page.cleanup(); }
      }catch(e){signal.throwIfAborted();throw new PdfCheckError(index,e);}
    }
    if(rebuilt)return;
    const squash = (value: string) => value.replace(/\s+/g, "");
    const actual = squash(text), allowed = squash(allowedText);
    for (const needle of needles) if (actual.split(squash(needle)).length > allowed.split(squash(needle)).length) throw new Error("Nachkontrolle: entfernter Text im Bild gefunden");
  } finally { await task.destroy(); }
}

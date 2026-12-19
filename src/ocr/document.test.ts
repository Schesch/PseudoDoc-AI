import { afterEach, expect, it, vi } from "vitest";
import type { Page } from "tesseract.js";
import type { PdfDocument } from "../pdf/engine";
import type { OcrClient } from "./client";
import { prepareOcrDocument } from "./document";

const deferred = () => {
  let resolve!: () => void, reject!: (error: unknown) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const result = { confidence: 99, blocks: [{ paragraphs: [{ lines: [{ words: [
  { text: "Nora", confidence: 99, bbox: { x0: 0, y0: 0, x1: 3, y1: 3 } },
] }] }] }] } as unknown as Page;

function fixture() {
  const canvases: { width: number; height: number }[] = [];
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 3, height: 3, close: vi.fn() })));
  vi.stubGlobal("document", { createElement: () => {
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(36).fill(255) }) }) };
    canvases.push(canvas); return canvas;
  } });
  const original: PdfDocument = { pageCount: () => 4, pageText: () => "Nora", pageSize: () => ({ width: 1, height: 1 }),
    imageCoverage: () => 1, renderPagePng: () => new Uint8Array([1]), spanBoxes: () => [{x0:0,x1:1,y0:0,y1:1}], findBoxes: () => [],
    redactAndExport: vi.fn(() => ({ bytes: new Uint8Array(), redactionCount: 0 })), destroy: vi.fn() };
  const second = deferred();
  const client = { busy: false, available: true, recognize: vi.fn(async () => result),
    terminate: vi.fn(() => { client.available = false; client.busy = false; second.reject(new Error("OCR beendet")); }) };
  return { original, client, second, canvases };
}
afterEach(() => vi.unstubAllGlobals());

it("überlappt OCR/NER mit genau einer Seite Vorlauf und stabiler Reihenfolge", async () => {
  const { original, client, canvases } = fixture();
  const first = deferred();
  const ready: number[] = [];
  const task = prepareOcrDocument(original, client as unknown as OcrClient, new AbortController().signal, {
    ready: async (doc, status) => {
      expect(() => doc.redactAndExport([])).toThrow("nicht abgeschlossen");
      expect(doc.pageText(status.page)).toBe("Nora");
      expect(status.analysable).toBe(true);
      ready.push(status.page);
      if (status.page === 0) await first.promise;
    },
  });
  await tick();
  expect(ready).toEqual([0]);
  expect(client.recognize).toHaveBeenCalledTimes(2); // n+1 fertig, n+2 noch nicht begonnen
  first.resolve();
  const prepared = await task;
  expect(ready).toEqual([0, 1, 2, 3]);
  expect(client.recognize).toHaveBeenCalledTimes(4);
  expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
  prepared.doc.destroy();
  expect(original.destroy).toHaveBeenCalledOnce();
});

it.each(["ner", "ocr", "cancel"])("stoppt bei %s beide Pfade, wartet Cleanup ab und startet keine weitere Seite", async (failure) => {
  const { original, client, second, canvases } = fixture();
  const controller = new AbortController(), first = deferred();
  let nerAborted = false;
  client.recognize.mockImplementationOnce(async () => result).mockImplementationOnce(async () => {
    client.busy = true;
    try { await second.promise; return result; } finally { client.busy = false; }
  });
  const task = prepareOcrDocument(original, client as unknown as OcrClient, controller.signal, {
    ready: async (_doc, _status, signal) => {
      signal.addEventListener("abort", () => { nerAborted = true; first.reject(signal.reason); }, { once: true });
      await first.promise;
    },
  });
  const rejected = expect(task).rejects.toThrow(failure === "cancel" ? "abgebrochen" : "defekt");
  await tick();
  expect(client.recognize).toHaveBeenCalledTimes(2);
  if (failure === "ner") first.reject(new Error("NER defekt"));
  else if (failure === "ocr") second.reject(new Error("OCR defekt"));
  else controller.abort(new Error("abgebrochen"));
  await rejected;
  expect(nerAborted).toBe(true);
  expect(client.recognize).toHaveBeenCalledTimes(2);
  if (failure !== "ocr") expect(client.terminate).toHaveBeenCalledOnce();
  expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
  expect(original.destroy).not.toHaveBeenCalled(); // Eigentümer zerstört erst nach Abwicklung.
});

it.each([1,3])("prüft %s helle Glyphen im PDF-Emblem ohne OCR-Beleg",async letters=>{
 const width=160,height=120,rgba=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(Math.hypot(x-80,y-60)<48)rgba.set([30,130,150,255],4*(y*width+x));
 for(let n=0;n<letters;n++)for(let y=50;y<70;y++)for(let x=55+16*n;x<67+16*n;x++)if(x<58+16*n||x>=64+16*n||y>=58&&y<62)rgba.set([255,255,255,255],4*(y*width+x));
 vi.stubGlobal('createImageBitmap',async()=>({width,height,close:()=>{}}));
 vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>({drawImage:()=>{},getImageData:()=>({data:rgba.slice()})})})});
 const original:PdfDocument={pageCount:()=>1,pageText:()=>'',pageSize:()=>({width:width/3,height:height/3}),imageCoverage:()=>1,renderPagePng:()=>new Uint8Array([1]),spanBoxes:()=>[],findBoxes:()=>[],redactAndExport:vi.fn(),destroy:vi.fn()};
 const {support}=await prepareOcrDocument(original,{recognize:async()=>({confidence:100,blocks:[]})} as unknown as OcrClient,new AbortController().signal);
 expect(support[0]!.analysable).toBe(true);
 const text=support[0]!.graphics!.filter(r=>r.uncertain);
 expect(text.length).toBe(letters===3?1:0);
 if(letters===3){expect(text[0]!.kind).toBe('unreadable-text');expect(text[0]!.box.x0).toBeLessThanOrEqual(55/3);expect(text[0]!.box.x1).toBeGreaterThanOrEqual(99/3);}
});

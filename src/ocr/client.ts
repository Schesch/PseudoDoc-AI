import type { Page } from "tesseract.js";
import manifest from "../../scripts/ocr-models.json";
import { prepareAssetCache } from "../detect/model-assets";

export const OCR_CACHE = "pseudodoc-ocr-v1";
export const OCR_ASSETS = manifest.files.map((file) => ({ ...file, url: `/ocr/lang/${file.language}.traineddata` }));
export const prepareOcrCache = (signal: AbortSignal, progress: (value: number) => void) =>
  prepareAssetCache(OCR_CACHE, OCR_ASSETS, signal, progress);

/** Gepinntes Tesseract-7-Workerprotokoll: sofort abbrechbar, auch während Init.
 * Die öffentliche createWorker-Promise liefert den Worker erst NACH Init und
 * verschluckt dort bestimmte Fehler. Kein eigener OCR-Algorithmus. */
export class OcrClient {
  private readonly worker = new Worker("/app/ocr-worker.js");
  private readonly pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private sequence = 0;
  private readonly lifetime = new AbortController();
  get stopped(): AbortSignal { return this.lifetime.signal; }
  private blank: Uint8Array | null = null;
  busy = false;
  get available(): boolean { return !this.stopped.aborted; }
  readonly ready: Promise<void>;

  constructor() {
    this.worker.onmessage = ({ data }) => {
      const pending = this.pending.get(data.jobId);
      if (!pending || data.status === "progress") return;
      clearTimeout(pending.timer);
      this.pending.delete(data.jobId);
      if (data.status === "resolve") pending.resolve(data.data);
      else pending.reject(new Error("Lokale OCR fehlgeschlagen")); // Keine Dokumentdaten in Fehlerlogs.
    };
    this.worker.onerror = (event) => { event.preventDefault(); this.terminate(); };
    this.ready = this.initialize().catch((error) => { this.terminate(); throw error; });
  }

  private call(action: string, payload: unknown): Promise<unknown> {
    if (!this.available) return Promise.reject(new Error("OCR beendet. Einrichtung erneut starten."));
    const jobId = String(++this.sequence);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.terminate(), 60_000);
      this.pending.set(jobId, { resolve, reject, timer });
      this.worker.postMessage({ workerId: "pseudodoc-ocr", jobId, action, payload });
    });
  }

  private async initialize(): Promise<void> {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white"; ctx.fillRect(0, 0, 32, 32);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("OCR-Initialisierung fehlgeschlagen"))));
    this.blank = new Uint8Array(await blob.arrayBuffer());
    const cache = await caches.open(OCR_CACHE);
    const langs = await Promise.all(OCR_ASSETS.map(async (asset) => {
      const response = await cache.match(asset.url);
      if (!response) throw new Error("OCR-Sprachdaten fehlen");
      return { code: asset.language, data: new Uint8Array(await response.arrayBuffer()) };
    }));
    await this.call("load", { options: { lstmOnly: true, corePath: `${location.origin}/ocr/core`, logging: false } });
    await this.call("loadLanguage", { langs, options: { langPath: `${location.origin}/ocr/lang`, cacheMethod: "none", gzip: false, lstmOnly: true } });
    // initialize erwartet Namen, NICHT die Binärdatenobjekte von loadLanguage.
    await this.call("initialize", { langs: "deu+ita+eng", oem: 1, config: { load_system_dawg: "0", load_freq_dawg: "0" } });
    await this.call("setParameters", { params: { tessedit_pageseg_mode: "3", user_defined_dpi: "216", classify_enable_learning: "0" } });
  }

  async recognize(png: Uint8Array, word=false): Promise<Page> {
    await this.ready;
    if (this.busy) throw new Error("OCR ist bereits beschäftigt");
    this.busy = true;
    try {
      return await this.call("recognize", { image: png, options: word?{tessedit_pageseg_mode:"8"}:{}, output: { text: true, blocks: true } }) as Page;
    } finally {
      try {
        if (this.available) {
          // SetImage leert Erkennungsdaten; anschließend auch die MEMFS-Eingabe
          // entfernen. Kein letztes Dokumentbild im warmen Modell-Worker halten.
          await this.call("recognize", { image: this.blank, options: {}, output: { text: false, blocks: false } });
          await this.call("FS", { method: "unlink", args: ["/input"] });
        }
      } catch (error) {
        // Nach fehlgeschlagener Bereinigung darf dieser Worker keine weitere Datei erhalten.
        this.terminate();
        throw error;
      } finally { this.busy = false; }
    }
  }

  terminate(): void {
    if (!this.available) return;
    this.lifetime.abort();
    this.worker.terminate();
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("OCR abgebrochen. Einrichtung erneut starten."));
    }
    this.pending.clear();
  }
}

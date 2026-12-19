/** Main-thread client for the NER Web Worker. Keeps model loading and inference
 *  off the UI thread; exposes the same NerRecognizer shape the pipeline uses,
 *  so detectAll does not care whether NER runs in a worker or in Node. */
import type { Span } from "../core/types";
import type { NerRequest, NerResponse } from "../workers/ner.worker";
import type { NerRecognizer, NerRunOptions } from "./ner";
import { resolveModel } from "./models";
import { METRICS, type AnalysisMetric, type Measure } from "../core/analysis-metrics";

export interface NerClient extends NerRecognizer {
  ready: Promise<void>;
  readonly available: boolean;
  readonly stopped: AbortSignal;
  terminate(): void;
}

/** Trennt defekte Erkennung von ungültigen Eingabedokumenten. */
export class NerFailure extends Error {
  override name = "NerFailure";
}

export function createNerClient(
  modelId: string,
  modelPath = "/models/",
  onProgress?: (fraction: number) => void,
): NerClient {
  const worker = new Worker(new URL("../workers/ner.worker.ts", import.meta.url), {
    type: "module",
  });

  let nextId = 1;
  const lifetime = new AbortController();
  const pending = new Map<number, { kind: NerRequest["kind"]; resolve: (spans: Span[]) => void; reject: (e: Error) => void;
    cleanup: () => void; progress?: NerRunOptions["onProgress"]; measure?: Measure }>();
  const terminate = (error = new Error("NER-Worker beendet")): void => {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    worker.terminate();
    for (const entry of pending.values()) { entry.cleanup(); entry.reject(error); }
    pending.clear();
  };
  worker.onerror = () => terminate(new Error("NER-Worker fehlgeschlagen"));
  worker.onmessageerror = () => terminate(new Error("Ungültige NER-Worker-Antwort"));

  worker.onmessage = (event: MessageEvent<NerResponse>) => {
    const message = event.data;
    if (lifetime.signal.aborted || !message || !["init", "detect", "progress", "inferenceProgress", "error"].includes(message.kind)) return;
    if (message.kind === "progress") {
      onProgress?.(message.fraction);
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    if (message.kind === "inferenceProgress") {
      if (entry.kind !== "detect" || !Number.isSafeInteger(message.total) || message.total < 1 ||
        !Number.isSafeInteger(message.completed) || message.completed < 0 || message.completed > message.total) {
        terminate(new Error("Ungültiger Analysefortschritt"));
        return;
      }
      entry.progress?.(message.completed, message.total);
      return;
    }
    if (message.kind !== "error" && message.kind !== entry.kind) {
      terminate(new Error("Unerwartete NER-Worker-Antwort"));
      return;
    }
    if (message.kind === "detect" && message.measurements) {
      for (const [name, value] of Object.entries(message.measurements)) {
        if (!value || !METRICS.includes(name as AnalysisMetric) || !Number.isFinite(value.ms) || value.ms < 0 ||
          !Number.isSafeInteger(value.count) || value.count < 0) {
          terminate(new Error("Ungültige Laufzeitmessung"));
          return;
        }
        entry.measure?.(name as AnalysisMetric, value.ms, value.count);
      }
    }
    pending.delete(message.id);
    entry.cleanup();
    if (message.kind === "error") entry.reject(new Error(message.error));
    else entry.resolve(message.kind === "detect" ? message.spans : []);
  };

  const send = (request: NerRequest, run: NerRunOptions = {}): Promise<Span[]> =>
    new Promise((resolve, reject) => {
      if (lifetime.signal.aborted) return reject(new Error("NER-Worker beendet"));
      if (run.signal?.aborted) return reject(run.signal.reason);
      // WASM kann während run() keine Cancel-Nachricht lesen. Den aktiven Worker
      // sofort beenden; erneute Einrichtung ist erst ohne Dokument erlaubt.
      const abort = () => terminate(run.signal?.reason ?? new DOMException("Abgebrochen", "AbortError"));
      const timer = setTimeout(() => terminate(new Error("NER-Worker antwortet nicht")), request.kind === "init" ? 180_000 : 60_000);
      pending.set(request.id, { kind: request.kind, resolve, reject, progress: run.onProgress, measure: run.measure,
        cleanup: () => { clearTimeout(timer); run.signal?.removeEventListener("abort", abort); } });
      run.signal?.addEventListener("abort", abort, { once: true });
      try { worker.postMessage(request); }
      catch { terminate(new Error("NER-Auftrag konnte nicht gesendet werden")); }
    });

  const ready = send({ id: nextId++, kind: "init", modelId, modelPath }).then(() => undefined);

  return {
    ready,
    stopped: lifetime.signal,
    get available() { return !lifetime.signal.aborted; },
    async detect(text: string, run: NerRunOptions = {}): Promise<Span[]> {
      try {
        run.signal?.throwIfAborted();
        await ready;
        run.signal?.throwIfAborted();
        const spans = await send({ id: nextId++, kind: "detect", text, ...(run.measure ? { diagnostics: true } : {}) }, run);
        const spec = resolveModel(modelId);
        return spans.map((span) => ({ ...span, model: `${spec.id}@${spec.revision} (${spec.precision})` }));
      } catch (error) {
        if (run.signal?.aborted) throw run.signal.reason;
        throw new NerFailure(error instanceof Error ? error.message : String(error), { cause: error });
      }
    },
    terminate,
  };
}

/** NER Web Worker: keeps model loading and inference off the UI thread
 *  (PLAN.md §8 — "Web Worker für Parsing und NER nutzen, damit UI reaktionsfähig
 *  bleibt"). All logic lives in ../detect/ner so it stays unit-testable; this
 *  file is only the transport shell. */
import type { Span } from "../core/types";
import type { Measurements } from "../core/analysis-metrics";
import { configureSelfHostedModels, createNerRecognizer, type NerRecognizer } from "../detect/ner";

export type NerRequest =
  | { id: number; kind: "init"; modelId: string; modelPath?: string }
  | { id: number; kind: "detect"; text: string; diagnostics?: boolean };

export type NerResponse =
  | { id: number; ok: true; kind: "init" }
  | { id: number; ok: true; kind: "detect"; spans: Span[]; measurements?: Measurements }
  | { id: number; kind: "inferenceProgress"; completed: number; total: number }
  /** Fire-and-forget download progress; carries no id because it is not a
   *  reply to a request. */
  | { kind: "progress"; fraction: number }
  | { kind: "error"; id: number; ok: false; error: string };

const ctx = self as unknown as {
  postMessage(message: NerResponse): void;
  onmessage: ((event: MessageEvent<NerRequest>) => void) | null;
};

let recognizer: NerRecognizer | null = null;

ctx.onmessage = async (event: MessageEvent<NerRequest>) => {
  const request = event.data;
  try {
    if (request.kind === "init") {
      // Produktion: Hauptseite prüft/speichert das Modell, Service Worker liefert Cache-only.
      await configureSelfHostedModels(request.modelPath, import.meta.env.DEV);
      recognizer = await createNerRecognizer(request.modelId, {
        onProgress: (fraction) => ctx.postMessage({ kind: "progress", fraction }),
      });
      // Auch lazy Runtime-/Thread-Initialisierung MUSS vor Dateiannahme erfolgen.
      // Ausschließlich erfundener Aufwärmtext; Ergebnisse werden verworfen.
      await recognizer.detect("Nora Testini, 01.09.2026, nora@example.test.");
      ctx.postMessage({ id: request.id, ok: true, kind: "init" });
      return;
    }
    if (!recognizer) throw new Error("NER worker used before init");
    const measurements: Measurements = {};
    const spans = await recognizer.detect(request.text, {
      onProgress: (completed, total) => ctx.postMessage({ id: request.id, kind: "inferenceProgress", completed, total }),
      measure: request.diagnostics ? (name, ms, count = 1) => {
        const previous = measurements[name] ?? { ms: 0, count: 0 };
        measurements[name] = { ms: previous.ms + ms, count: previous.count + count };
      } : undefined,
    });
    ctx.postMessage({ id: request.id, ok: true, kind: "detect", spans, ...(request.diagnostics ? { measurements } : {}) });
  } catch (error) {
    ctx.postMessage({ kind: "error", id: request.id, ok: false, error: (error as Error).message });
  }
};

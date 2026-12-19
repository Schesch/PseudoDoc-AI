/** The complete detection path: deterministic validators first, then any local
 *  NER models over chunked text, merged into one non-overlapping result
 *  (PLAN.md §5, §12). Validators win overlaps — a checksum beats a guess.
 *
 *  PII, GLiNER2.5 oder beide laufen vor der Prüfentscheidung über alle Klassen.
 *  Die Kategorienwahl steuert erst die spätere Behandlung, nicht die Suche. */
import { detectDeterministic } from "../core/detect";
import { mergeSpans } from "../core/merge";
import type { EntityType, Span } from "../core/types";
import { chunkText } from "./chunk";
import type { NerRecognizer } from "./ner";
import type { Measure } from "../core/analysis-metrics";

/** Run NER over chunks and lift every span back into full-text coordinates. */
export async function detectWithNer(text: string, ner: NerRecognizer, signal?: AbortSignal,
  onProgress?: (chunk: number, chunks: number, completed: number, window?: number, windows?: number) => void,
  measure?: Measure): Promise<Span[]> {
  const spans: Span[] = [];
  const chunks = chunkText(text);
  for (const [index, chunk] of chunks.entries()) {
    signal?.throwIfAborted();
    onProgress?.(index + 1, chunks.length, index);
    const found = await ner.detect(chunk.text, { signal, measure,
      onProgress: (window, windows) => onProgress?.(index + 1, chunks.length, index, window, windows),
    });
    signal?.throwIfAborted();
    for (const span of found) {
      const start = span.start + chunk.offset;
      const end = span.end + chunk.offset;
      spans.push({ ...span, start, end, text: text.slice(start, end) });
    }
    onProgress?.(index + 1, chunks.length, index + 1);
  }
  return spans;
}

export interface DetectionOptions {
  readonly measure?: Measure;
  /** Dateiwechsel beendet die alte Analyse zwischen Worker-Antworten. */
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: DetectionProgress) => void;
  /** Ein/zwei Modelle, sequenzielle Union. Leer nur für isolierte Regeltests;
   *  die App verlangt alle ausgewählten Worker vor der Dokumentfreigabe. */
  readonly recognizers?: readonly NerRecognizer[];
  /** Keep only these entity types. Omitted = keep everything (legacy callers). */
  readonly allowedTypes?: ReadonlySet<EntityType>;
  /** Skip the deterministic validators (selection needs none of them). */
  readonly skipValidators?: boolean;
}

export interface DetectionProgress {
  readonly model: number;
  readonly models: number;
  readonly chunk: number;
  readonly chunks: number;
  /** Erst nach dem letzten gewählten Modell vollständig bearbeitete Abschnitte. */
  readonly completedChunks: number;
  readonly window?: number;
  readonly windows?: number;
}

/** Full detection for one text. Backward compatible: pass a single recognizer or
 *  nothing, or the options object for the Phase 12 selection-driven path. */
export async function detectAll(
  text: string,
  nerOrOptions?: NerRecognizer | DetectionOptions,
): Promise<Span[]> {
  const options: DetectionOptions =
    nerOrOptions && "detect" in nerOrOptions
      ? { recognizers: [nerOrOptions] }
      : (nerOrOptions ?? {});
  const { recognizers = [], allowedTypes, skipValidators = false, signal } = options;
  signal?.throwIfAborted();

  const validatorStart = performance.now();
  const deterministic = skipValidators ? [] : detectDeterministic(text);
  options.measure?.("validators", performance.now() - validatorStart);
  const neural: Span[] = [];
  for (const [index, ner] of recognizers.entries()) {
    neural.push(...(await detectWithNer(text, ner, signal, (chunk, chunks, completed, window, windows) =>
      options.onProgress?.({ model: index + 1, models: recognizers.length, chunk, chunks,
        completedChunks: index === recognizers.length - 1 ? completed : 0, window, windows }), options.measure)));
  }

  const mergeStart = performance.now();
  const merged = mergeSpans([...deterministic, ...neural]);
  options.measure?.("merge", performance.now() - mergeStart);
  return allowedTypes ? merged.filter((span) => allowedTypes.has(span.type)) : merged;
}

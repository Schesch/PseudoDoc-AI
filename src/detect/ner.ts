/** Local multilingual NER (Transformers.js). Runs in a Web Worker in the app;
 *  this module holds the model-independent logic so it stays unit-testable.
 *
 *  Transformers.js token-classification returns RAW BIO tokens with subword
 *  pieces ("##ssandra") and NO character offsets — only a token index. So we
 *  aggregate BIO groups ourselves and re-locate each entity in the source text
 *  with a monotonically advancing cursor (which also keeps repeated names
 *  mapped to their correct occurrence). */
import type { EntityType, Span } from "../core/types";
import { type AggregationConfig, resolveModel } from "./models";
import manifest from "../../scripts/browser-models.json";
import { createGlinerRecognizer } from "./gliner";
import { modelAssets, matchesAsset } from "./model-assets";
import type { Measure } from "../core/analysis-metrics";

/** NER label -> our neutral categories. MISC is deliberately dropped: too noisy
 *  to drive redaction decisions. LOC maps to ADDRESS (places are replaced by
 *  ADDRESS-A per PLAN.md §4). */
const LABEL_TO_TYPE: Readonly<Record<string, EntityType>> = {
  PER: "PERSON",
  PERSON: "PERSON",
  ORG: "ORGANIZATION",
  LOC: "ADDRESS",
};

export interface RawNerToken {
  entity: string;
  score: number;
  index: number;
  word: string;
}

/** Max characters allowed between two words of one entity when re-locating it.
 *  Covers a space or light punctuation; anything larger means we drifted. */
const MAX_WORD_GAP = 3;

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** Shortest span we accept as an entity.
 *
 *  A one-character span cannot identify anybody, but it is actively dangerous:
 *  the redaction searches for the literal string, so a needle of "l" matches
 *  inside almost every word on the page. Observed on the fixture: an ORG group
 *  ending in "S.r.l." resolved to the bare "l", which produced 49 replacements
 *  and then made the post-export check permanently unsatisfiable — the export
 *  could never succeed again. Dropping such a span loses no information. */
const MIN_ENTITY_CHARS = 2;

/** Expand a span to whole words.
 *
 *  Critical for safety: a BIO group can START with a subword continuation
 *  ("##rkasse" of "Sparkasse") when the preceding token was labelled O. Without
 *  snapping we would emit the fragment "rkasse", redact that, and leave "Spa"
 *  legible in the export. Expansion only ever grows inside one word, never
 *  across whitespace, so it cannot merge two separate entities. */
function snapToWordBoundaries(text: string, start: number, end: number): [number, number] {
  let s = start;
  let e = end;
  while (s > 0 && WORD_CHAR.test(text[s - 1]!)) s--;
  while (e < text.length && WORD_CHAR.test(text[e]!)) e++;
  return [s, e];
}

function labelParts(entity: string): { prefix: string; label: string } {
  const dash = entity.indexOf("-");
  if (dash === -1) return { prefix: "", label: entity };
  return { prefix: entity.slice(0, dash), label: entity.slice(dash + 1) };
}

/** Default config = the current multilingual-BERT behaviour, so callers that do
 *  not pass one (and the existing tests) are unchanged. */
const BERT_CONFIG: AggregationConfig = {
  labelToType: LABEL_TO_TYPE,
  grouping: "bio",
  mergePersonParts: false,
  minScore: 0.5,
};

/** A span plus the raw model label it came from — kept only long enough to do
 *  the given/surname person merge, then discarded. */
interface LabeledSpan extends Span {
  readonly sourceLabel: string;
}

/** Group raw tokens into entities and resolve character offsets in `text`.
 *  Pure — no model required, so this is directly unit-testable. The config
 *  makes it work for both a BIO model and a model that tags every subword B-
 *  and splits given/surname (PLAN.md §12a). */
export function aggregateTokens(
  text: string,
  tokens: readonly RawNerToken[],
  config: AggregationConfig = BERT_CONFIG,
): Span[] {
  const { labelToType, grouping, mergePersonParts, minScore } = config;
  const groups: RawNerToken[][] = [];
  let current: RawNerToken[] = [];
  let previous: RawNerToken | null = null;

  for (const token of tokens) {
    if (token.score < minScore) continue;
    const { prefix, label } = labelParts(token.entity);
    if (!(label in labelToType)) {
      previous = null;
      if (current.length) groups.push(current);
      current = [];
      continue;
    }
    const prevLabel = previous ? labelParts(previous.entity).label : null;
    const contiguous = previous !== null && token.index === previous.index + 1;
    // "bio": a B- prefix begins a new entity. "type": only a label change or a
    // gap does — because this model tags every subword B-, so honouring B-
    // would split every word into single characters.
    const startsNew =
      (grouping === "bio" && prefix === "B") || label !== prevLabel || !contiguous;
    if (startsNew && current.length) {
      groups.push(current);
      current = [];
    }
    current.push(token);
    previous = token;
  }
  if (current.length) groups.push(current);

  const spans: LabeledSpan[] = [];
  let cursor = 0;

  for (const group of groups) {
    const first = group[0];
    if (!first) continue;
    const sourceLabel = labelParts(first.entity).label;
    const type = labelToType[sourceLabel];
    if (!type) continue;

    // Rebuild surface words from subword pieces. "##" is WordPiece continuation;
    // SentencePiece models return pieces without a marker, which the cursor
    // relocation below stitches back together via zero-gap matches.
    const words: string[] = [];
    for (const token of group) {
      if (token.word.startsWith("##") && words.length > 0) {
        words[words.length - 1] += token.word.slice(2);
      } else {
        words.push(token.word.replace(/^##/, ""));
      }
    }
    if (words.length === 0 || !words[0]) continue;

    const found = text.indexOf(words[0], cursor);
    if (found === -1) continue; // could not re-locate: drop rather than guess
    let end = found + words[0].length;
    for (const word of words.slice(1)) {
      const at = text.indexOf(word, end);
      if (at === -1 || at - end > MAX_WORD_GAP) break; // drifted: keep what we have
      end = at + word.length;
    }
    const [start, snappedEnd] = snapToWordBoundaries(text, found, end);
    if (snappedEnd - start < MIN_ENTITY_CHARS) {
      cursor = snappedEnd;
      continue;
    }

    spans.push({
      start,
      end: snappedEnd,
      text: text.slice(start, snappedEnd),
      type,
      source: "ner",
      // Conservative: the weakest token decides the group's confidence.
      confidence: Math.min(...group.map((t) => t.score)),
      sourceLabel,
    });
    cursor = snappedEnd;
  }

  const merged = mergePersonParts ? mergeGivenSurname(text, spans) : spans;
  return merged.map(({ sourceLabel: _drop, ...span }) => span);
}

/** Labels that name a person's given part vs family part, for the merge. */
const GIVEN_LABELS = new Set(["GIVENNAME", "TITLE"]);
const FAMILY_LABELS = new Set(["SURNAME"]);
/** Widest gap (chars) between a given name and a surname to still be one person
 *  — a space or a short particle ("de", "von"). Beyond this they are separate. */
const NAME_JOIN_GAP = 4;

/** Merge an adjacent GIVENNAME/TITLE span and the SURNAME span that follows it
 *  into ONE person, so "Mario Rossi" is one identifier, not two. Consumes the
 *  pair, so "Mario Rossi Luca Bianchi" (given surname given surname) yields two
 *  people, never a run-on — the same identity-safety reasoning that forbids
 *  merging two same-type spans (docs/decisions/002). */
function mergeGivenSurname(text: string, spans: readonly LabeledSpan[]): LabeledSpan[] {
  const out: LabeledSpan[] = [];
  for (let i = 0; i < spans.length; i++) {
    const a = spans[i]!;
    const b = spans[i + 1];
    if (
      b &&
      a.type === "PERSON" &&
      b.type === "PERSON" &&
      GIVEN_LABELS.has(a.sourceLabel) &&
      FAMILY_LABELS.has(b.sourceLabel) &&
      b.start >= a.end &&
      b.start - a.end <= NAME_JOIN_GAP
    ) {
      out.push({
        start: a.start,
        end: b.end,
        text: text.slice(a.start, b.end),
        type: "PERSON",
        source: "ner",
        confidence: Math.min(a.confidence, b.confidence),
        sourceLabel: "PERSON",
      });
      i++; // consume the surname too
    } else {
      out.push(a);
    }
  }
  return out;
}

// --- model runner -----------------------------------------------------------

interface TokenClassificationFn {
  (text: string): Promise<RawNerToken[]>;
}

export interface NerRunOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (completed: number, total: number) => void;
  readonly measure?: Measure;
}

export interface NerRecognizer {
  detect(text: string, options?: NerRunOptions): Promise<Span[]>;
}

export interface NerOptions {
  /** Quantization. q8 keeps the download small enough to self-host. */
  dtype?: "q8" | "fp32" | "fp16";
  minScore?: number;
  /** 0..1 while the model files load. The download is ~180 MB, so the setup
   *  step needs real progress rather than an indeterminate spinner. */
  onProgress?: (fraction: number) => void;
}

/** Progress events Transformers.js emits while fetching model files. */
interface ProgressEvent {
  status?: string;
  loaded?: number;
  total?: number;
}

/** Lock Transformers.js to self-hosted model files. MUST be called before
 *  createNerRecognizer in the app: the product may not fetch models from a CDN,
 *  and once a document is open no network request may happen at all
 *  (CLAUDE.md constraint 1 + 8). Node-side evaluation deliberately skips this.
 *
 *  allowLocalModels is NOT redundant. Transformers.js defaults it to
 *  `!(IS_BROWSER_ENV || IS_WEBWORKER_ENV || ...)` — i.e. FALSE inside a Web
 *  Worker, which is exactly where we run. Setting only allowRemoteModels=false
 *  therefore closes BOTH load paths and the model can never load in the
 *  browser, while Node (where allowLocalModels defaults to true) works fine.
 *  That mismatch is why the offline evaluation passed and the app reported
 *  "model unavailable". */
/** Fetch dekomprimiert bereits. Bekannte Dateigröße verhindert quadratisches
 * Pufferwachstum im Fortschrittsleser bei fehlendem Content-Length (z. B. gzip).
 */
export function boundedModelResponse(response: Response, expectedBytes: number): Response {
  let received = 0;
  const headers = new Headers(response.headers);
  headers.set("content-length", String(expectedBytes));
  headers.delete("content-encoding");
  const body = response.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > expectedBytes) throw new Error("Modell-Download größer als das geprüfte Paket");
      controller.enqueue(chunk);
    },
    flush() {
      if (received !== expectedBytes) throw new Error("Modell-Download unvollständig");
    },
  })) ?? null;
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

export async function configureSelfHostedModels(basePath = "/models/", cacheInWorker = true): Promise<void> {
  const { env } = await import("@huggingface/transformers");
  const { wasmPaths, wasmThreadCount } = await import("./wasm-assets");
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = basePath;
  env.useBrowserCache = cacheInWorker;
  // Transformers.js 4 setzt sonst trotz lokaler Modelle einen jsDelivr-Pfad.
  // Der PWA-Cache hält diese Build-Assets offline; keine unfreigegebenen Blob-Module.
  const wasm = env.backends.onnx.wasm;
  if (!wasm) throw new Error("WASM-Laufzeit nicht verfügbar");
  wasm.wasmPaths = wasmPaths;
  wasm.numThreads = wasmThreadCount();
  env.useWasmCache = false;
  const base = typeof location === "undefined" ? "http://localhost/" : location.href;
  const sizes = new Map(manifest.models.flatMap((model) => model.files.map((file) => [
    new URL(`${basePath.replace(/\/$/, "")}/${model.id}/${file.path}`, base).pathname, file.bytes,
  ] as const)));
  // Modelle landen bereits in der Cache API. Eine zweite HTTP-Cache-Kopie kann
  // bei großen ONNX-Dateien mit ERR_CACHE_WRITE_FAILURE abbrechen.
  env.fetch = (input, init) => {
    const target = input instanceof Request ? input.url : String(input);
    if (typeof location !== "undefined" && new URL(target, location.href).origin !== location.origin) {
      throw new Error("Externe Modellressource blockiert");
    }
    const expected = sizes.get(new URL(target, base).pathname);
    return fetch(input, { ...init, cache: "no-store" }).then((response) =>
      response.ok && expected !== undefined ? boundedModelResponse(response, expected) : response);
  };
}

/** Load a token-classification model and expose it as a Span producer.
 *  WASM is the mandatory path (Safari); WebGPU may accelerate but is optional.
 *
 *  `modelKeyOrId` is a registry key ("multilingual-bert" / "multilang-pii") or a
 *  raw model id; the registry supplies the per-model aggregation config, so the
 *  two models' very different token output is handled without any caller
 *  knowing the difference. */
export async function createNerRecognizer(
  modelKeyOrId: string,
  options: NerOptions = {},
): Promise<NerRecognizer> {
  const spec = resolveModel(modelKeyOrId);
  if (spec.runtime === "gliner-boundary") {
    // Statischer Import: ein geteilter dynamischer Manifest-Chunk kann sonst den
    // Worker-Einstieg rückimportieren und in WebKit dessen Handler neu installieren.
    const assets = modelAssets("gliner-2.5");
    return createGlinerRecognizer(async (path) => {
      const asset = assets.find((entry) => entry.path === path);
      if (!asset) throw new Error("Unbekanntes GLiNER-Asset");
      const response = await fetch(asset.url, { cache: "no-store" });
      if (!response.ok) throw new Error(`GLiNER-Datei nicht verfügbar (${response.status})`);
      const bytes = await boundedModelResponse(response, asset.bytes).arrayBuffer();
      if (!await matchesAsset(bytes, asset)) throw new Error("GLiNER-Prüfsumme falsch");
      return new Uint8Array(bytes);
    });
  }
  const config: AggregationConfig = {
    labelToType: spec.labelToType,
    grouping: spec.grouping,
    mergePersonParts: spec.mergePersonParts,
    minScore: options.minScore ?? spec.minScore,
  };
  const { pipeline } = await import("@huggingface/transformers");
  const { onProgress } = options;
  // Several files are fetched; report the largest one's progress, because the
  // weights dominate the download and a per-file reset would look like a stall.
  const seen = new Map<string, { loaded: number; total: number }>();
  const pipe = (await pipeline("token-classification", spec.id, {
    dtype: options.dtype ?? "q8",
    ...(onProgress
      ? {
          progress_callback: (event: ProgressEvent): void => {
            if (event.status !== "progress" || !event.total) return;
            seen.set(String(event.total), {
              loaded: event.loaded ?? 0,
              total: event.total,
            });
            const biggest = [...seen.values()].sort((a, b) => b.total - a.total)[0];
            if (biggest) onProgress(Math.min(1, biggest.loaded / biggest.total));
          },
        }
      : {}),
  })) as unknown as TokenClassificationFn;

  return {
    async detect(text: string, run: NerRunOptions = {}): Promise<Span[]> {
      run.signal?.throwIfAborted();
      if (!text.trim()) return [];
      const start = performance.now();
      const tokens = await pipe(text);
      run.signal?.throwIfAborted();
      run.measure?.("pii", performance.now() - start);
      return aggregateTokens(text, tokens, config);
    },
  };
}

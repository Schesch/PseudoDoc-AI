/** GLiNER2.5 Boundary-Adapter. Nur Entitätsextraktion, vollständig im Worker.
 * Schema/Decoder entsprechen gliner2 2.0.0 (Apache-2.0); keine Cloud-API.
 */
import type { EntityType, Span } from "../core/types";
import type { NerRecognizer, NerRunOptions } from "./ner";
import type { InferenceSession, Tensor } from "onnxruntime-web";

export const GLINER_LABELS: Readonly<Record<string, EntityType>> = {
  person: "PERSON", organization: "ORGANIZATION", address: "ADDRESS", date: "DATE",
  email: "EMAIL", phone_number: "PHONE", tax_id: "TAX-ID", iban: "BANK-ACCOUNT",
  government_id: "DOCUMENT-ID", confidential_clause: "CONFIDENTIAL",
};
const MAX_WORDS = 256;
const MAX_TOKENS = 512;
const OVERLAP_WORDS = 64;
interface Word { start: number; end: number; ids: number[] }
export interface GlinerInput { ids: number[]; queries: number[]; positions: number[]; words: Word[] }

/** Eigene UTF-16-Offsets, nie Suche nach dekodierten/normalisierten Modellwörtern. */
export function packGliner(text: string, encode: (piece: string) => number[]): GlinerInput[] {
  const schema: number[] = [];
  const queries: number[] = [];
  for (const piece of ["(", "[P]", "entities", "(", ...Object.keys(GLINER_LABELS).flatMap((label) => ["[E]", label]), ")", ")", "[SEP_TEXT]"]) {
    if (piece === "[E]") queries.push(schema.length);
    const ids = encode(piece);
    if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 0)) throw new Error("Ungültige GLiNER-Schematoken");
    schema.push(...ids);
  }
  if (schema.length >= MAX_TOKENS) throw new Error("GLiNER-Schema überschreitet das Kontextfenster");
  const words = Array.from(text.matchAll(/(?:https?:\/\/[^\s]+|www\.[^\s]+)|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|@[a-z0-9_]+|[\p{L}\p{N}_]+(?:[-_][\p{L}\p{N}_]+)*|\S/giu), (match): Word => {
    const ids = encode(match[0].toLowerCase());
    if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 0) || ids.length + schema.length > MAX_TOKENS) {
      throw new Error("GLiNER kann eine Textstelle nicht vollständig tokenisieren");
    }
    return { start: match.index, end: match.index + match[0].length, ids };
  });
  const inputs: GlinerInput[] = [];
  for (let start = 0; start < words.length;) {
    const ids = [...schema];
    const positions: number[] = [];
    let end = start;
    while (end < words.length && end - start < MAX_WORDS && ids.length + words[end]!.ids.length <= MAX_TOKENS) {
      positions.push(ids.length);
      ids.push(...words[end]!.ids);
      end++;
    }
    if (end === start) throw new Error("GLiNER-Kontextfenster ist zu klein");
    inputs.push({ ids, queries, positions, words: words.slice(start, end) });
    if (end === words.length) break;
    start = Math.max(start + 1, end - OVERLAP_WORDS);
  }
  return inputs;
}

/** Maximum-Gesamtscore ohne Überlappung, wie die Python-Policy `flat`.
 * Exakte Duplikate vorher entfernen; stabile Reihenfolge auch bei Gleichstand. */
export function flatGlinerSpans(spans: readonly Span[]): Span[] {
  const rank = (a: Span, b: Span) => b.confidence - a.confidence || a.start - b.start || a.end - b.end;
  const distinct = new Map<string, Span>();
  for (const span of [...spans].sort(rank)) {
    const key = `${span.start}:${span.end}`;
    if (!distinct.has(key)) distinct.set(key, span);
  }
  const sorted = [...distinct.values()].sort((a, b) => a.end - b.end || a.start - b.start || rank(a, b));
  const best: { score: number; spans: Span[] }[] = [{ score: 0, spans: [] }];
  const prefer = (a: Span[], b: Span[]): boolean => {
    if (a.length !== b.length) return a.length > b.length;
    const aa = [...a].sort(rank), bb = [...b].sort(rank);
    for (let i = 0; i < aa.length; i++) { const delta = rank(aa[i]!, bb[i]!); if (delta) return delta < 0; }
    return false;
  };
  for (const [i, span] of sorted.entries()) {
    let previous = i - 1;
    while (previous >= 0 && sorted[previous]!.end > span.start) previous--;
    const withSpan = { score: best[previous + 1]!.score + span.confidence, spans: [...best[previous + 1]!.spans, span] };
    const without = best[i]!;
    best.push(withSpan.score > without.score || (withSpan.score === without.score && prefer(withSpan.spans, without.spans)) ? withSpan : without);
  }
  return best.at(-1)!.spans.sort(rank);
}

export interface GlinerOutput {
  indices: ArrayLike<number | bigint>; logits: ArrayLike<number>;
  valid: ArrayLike<number>; nulls: ArrayLike<number>; candidates: number;
}
export function decodeGliner(text: string, input: GlinerInput, output: GlinerOutput): Span[] {
  const labels = Object.entries(GLINER_LABELS);
  const count = labels.length * output.candidates;
  if (!Number.isSafeInteger(output.candidates) || output.candidates < 1 || output.candidates > 1024 ||
    output.indices.length !== count * 2 || output.logits.length !== count || output.valid.length !== count || output.nulls.length !== labels.length) {
    throw new Error("Ungültige GLiNER-Ausgabeform");
  }
  const spans: Span[] = [];
  for (const [query, [, type]] of labels.entries()) {
    const nullLogit = output.nulls[query]!;
    if (!Number.isFinite(nullLogit)) throw new Error("Ungültiger GLiNER-Abstention-Wert");
    // Python: sigmoid(null_logit) > 0.5. Nicht mit dem besten Kandidaten vergleichen.
    if (nullLogit > 0) continue;
    const candidates: Span[] = [];
    for (let c = 0; c < output.candidates; c++) {
      const i = query * output.candidates + c;
      if (!output.valid[i]) continue;
      const logit = output.logits[i]!;
      if (!Number.isFinite(logit)) throw new Error("Ungültiger GLiNER-Score");
      if (logit < 0) continue; // Temperatur 1.0, Schwelle 0.5; nicht am Testkorpus optimiert.
      const first = Number(output.indices[i * 2]), last = Number(output.indices[i * 2 + 1]);
      if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 0 || first >= last || last > input.words.length) {
        throw new Error("GLiNER meldet ungültige Wortpositionen");
      }
      const start = input.words[first]!.start, end = input.words[last - 1]!.end;
      candidates.push({ start, end, text: text.slice(start, end), type, source: "ner", confidence: 1 / (1 + Math.exp(-logit)) });
    }
    spans.push(...flatGlinerSpans(candidates));
  }
  return spans;
}

/** Alle Assets vor Dokumentöffnung laden. In detect() ausschließlich RAM/WASM. */
export async function createGlinerRecognizer(loadAsset: (file: string) => Promise<Uint8Array>): Promise<NerRecognizer> {
  const [{ PreTrainedTokenizer }, ort, { wasmPaths, wasmThreadCount }] = await Promise.all([
    import("@huggingface/transformers"), import("onnxruntime-web"), import("./wasm-assets"),
  ]);
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.numThreads = wasmThreadCount();
  ort.env.wasm.proxy = false;
  const tokenizer = new PreTrainedTokenizer(JSON.parse(new TextDecoder().decode(await loadAsset("tokenizer.json"))), {});
  const encoder = await ort.InferenceSession.create(await loadAsset("encoder.onnx"), { executionProviders: ["wasm"] });
  let head: InferenceSession;
  try { head = await ort.InferenceSession.create(await loadAsset("boundary-head.onnx"), { executionProviders: ["wasm"] }); }
  catch (error) { await encoder.release(); throw error; }
  const i64 = (values: number[], dims: number[]) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), dims);
  return {
    async detect(text, run: NerRunOptions = {}) {
      run.signal?.throwIfAborted();
      const spans: Span[] = [];
      const tokenStart = performance.now();
      const inputs = packGliner(text, (piece) => tokenizer.encode(piece, { add_special_tokens: false }));
      run.measure?.("tokenize", performance.now() - tokenStart, inputs.reduce((sum, input) => sum + input.ids.length, 0));
      for (const [index, input] of inputs.entries()) {
        run.onProgress?.(index, inputs.length);
        run.signal?.throwIfAborted();
        const tensors: Tensor[] = [];
        const track = <T extends Record<string, Tensor>>(values: T): T => { tensors.push(...Object.values(values)); return values; };
        try {
          const feeds = track({ input_ids: i64(input.ids, [1, input.ids.length]), attention_mask: i64(input.ids.map(() => 1), [1, input.ids.length]) });
          const encoderStart = performance.now();
          const encoded = track(await encoder.run(feeds));
          run.signal?.throwIfAborted();
          run.measure?.("encoder", performance.now() - encoderStart);
          const hidden = encoded[encoder.outputNames[0]!]!;
          if (hidden.type !== "float32" || hidden.dims[0] !== 1 || hidden.dims[1] !== input.ids.length || hidden.dims[2] !== 768) throw new Error("Ungültige GLiNER-Encoder-Ausgabe");
          const gather = (positions: number[], size: number) => {
            const data = new Float32Array(size * 768);
            for (const [i, position] of positions.entries()) data.set((hidden.data as Float32Array).subarray(position * 768, (position + 1) * 768), i * 768);
            return new ort.Tensor("float32", data, [1, size, 768]);
          };
          const headFeeds = track({
            text_states: gather(input.positions, MAX_WORDS),
            text_mask: i64(Array.from({ length: MAX_WORDS }, (_, i) => Number(i < input.words.length)), [1, MAX_WORDS]),
            query_states: gather(input.queries, input.queries.length),
            query_mask: i64(input.queries.map(() => 1), [1, input.queries.length]),
          });
          const headStart = performance.now();
          const result = track(await head.run(headFeeds));
          run.signal?.throwIfAborted();
          run.measure?.("head", performance.now() - headStart);
          const indices = result.cand_indices!, logits = result.pair_logits!, valid = result.cand_valid!, nulls = result.null_logits!;
          if (indices?.type !== "int64" || logits?.type !== "float32" || valid?.type !== "bool" || nulls?.type !== "float32") throw new Error("Ungültige GLiNER-Head-Ausgabe");
          spans.push(...decodeGliner(text, input, { indices: indices.data as BigInt64Array, logits: logits.data as Float32Array,
            valid: valid.data as Uint8Array, nulls: nulls.data as Float32Array, candidates: logits.dims[2]! }));
        } finally {
          for (const value of tensors) value.dispose();
        }
        run.onProgress?.(index + 1, inputs.length);
      }
      return spans;
    },
  };
}

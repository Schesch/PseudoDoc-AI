import { describe, expect, it, vi } from "vitest";
import { aggregateTokens, boundedModelResponse, configureSelfHostedModels, type RawNerToken } from "./ner";

vi.mock("@huggingface/transformers", () => ({ env: { backends: { onnx: { wasm: {} } } } }));

it("begrenzt dekomprimierte Downloads auf die Manifestgröße und meldet den echten Umfang", async () => {
  const response = boundedModelResponse(new Response("abc", { headers: { "content-encoding": "gzip" } }), 3);
  expect(response.headers.get("content-length")).toBe("3");
  expect(response.headers.has("content-encoding")).toBe(false);
  expect(await response.text()).toBe("abc");
  await expect(boundedModelResponse(new Response("abcd"), 3).text()).rejects.toThrow("größer");
  await expect(boundedModelResponse(new Response("ab"), 3).text()).rejects.toThrow("unvollständig");
});

it("lädt selbst gehostete Modelle ohne doppelte HTTP-Cache-Kopie", async () => {
  const { env } = await import("@huggingface/transformers");
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
  vi.stubGlobal("location", new URL("https://pseudodoc.invalid/"));
  try {
    await configureSelfHostedModels();
    expect(env.allowRemoteModels).toBe(false);
    expect(env.allowLocalModels).toBe(true);
    expect(JSON.stringify(env.backends.onnx.wasm?.wasmPaths)).not.toContain("https:");
    expect(env.useWasmCache).toBe(false);
    await env.fetch("/models/test/config.json", { method: "GET" });
    expect(request).toHaveBeenCalledWith("/models/test/config.json", { method: "GET", cache: "no-store" });
    expect(() => env.fetch("https://cdn.example.invalid/model.wasm")).toThrow("Externe Modellressource");
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    request.mockRestore();
  }
});

/** Verbatim output of Xenova/distilbert-base-multilingual-cased-ner-hrl for the
 *  sentence below (captured 2026-07-21). Keeps the aggregation honest against
 *  what the model really emits: subword pieces, no character offsets. */
const TEXT =
  "Die Mandantin Dr. Alessandra Gunsch hat die Kanzlei Brunner und Partner beauftragt.";
const TOKENS: RawNerToken[] = [
  { entity: "B-PER", score: 0.9998979568481445, index: 7, word: "Ale" },
  { entity: "I-PER", score: 0.9996775388717651, index: 8, word: "##ssandra" },
  { entity: "I-PER", score: 0.9995729923248291, index: 9, word: "Guns" },
  { entity: "I-PER", score: 0.9995564818382263, index: 10, word: "##ch" },
  { entity: "B-PER", score: 0.877019464969635, index: 16, word: "Brunner" },
];

describe("aggregateTokens", () => {
  it("rebuilds subword pieces into a full name with correct offsets", () => {
    const spans = aggregateTokens(TEXT, TOKENS);
    expect(spans).toHaveLength(2);
    const [name, brunner] = spans;
    expect(name!.text).toBe("Alessandra Gunsch");
    expect(name!.type).toBe("PERSON");
    expect(name!.source).toBe("ner");
    expect(TEXT.slice(name!.start, name!.end)).toBe("Alessandra Gunsch");
    // second group starts because index jumps 10 -> 16 and label is B-
    expect(brunner!.text).toBe("Brunner");
  });

  it("uses the weakest token as the group confidence", () => {
    const [name] = aggregateTokens(TEXT, TOKENS);
    expect(name!.confidence).toBeCloseTo(0.9995564818382263, 6);
  });

  it("drops tokens below minScore", () => {
    const spans = aggregateTokens(TEXT, TOKENS, { labelToType: { PER: "PERSON", ORG: "ORGANIZATION", LOC: "ADDRESS" }, grouping: "bio", mergePersonParts: false, minScore: 0.9 });
    expect(spans).toHaveLength(1); // "Brunner" (0.877) filtered out
    expect(spans[0]!.text).toBe("Alessandra Gunsch");
  });

  it("maps LOC to ADDRESS and ignores MISC", () => {
    const text = "Die Firma zog nach Meran, laut Vertrag.";
    const tokens: RawNerToken[] = [
      { entity: "B-LOC", score: 0.99, index: 5, word: "Meran" },
      { entity: "B-MISC", score: 0.99, index: 8, word: "Vertrag" },
    ];
    const spans = aggregateTokens(text, tokens);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.type).toBe("ADDRESS");
    expect(spans[0]!.text).toBe("Meran");
  });

  it("snaps a mid-word subword fragment out to the full word", () => {
    // Real failure seen in evaluation: the group starts with "##rkasse" because
    // the preceding token was labelled O. Emitting "rkasse" would redact the
    // fragment and leave "Spa" readable in the export.
    const text = "Er ist bei der Südtiroler Sparkasse beschäftigt.";
    const tokens: RawNerToken[] = [
      { entity: "I-ORG", score: 0.95, index: 9, word: "##rkasse" },
    ];
    const spans = aggregateTokens(text, tokens);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.text).toBe("Sparkasse");
  });

  it("maps repeated names to their own occurrence, not the first one twice", () => {
    const text = "Kofler klagt. Später erscheint Kofler erneut.";
    const tokens: RawNerToken[] = [
      { entity: "B-PER", score: 0.99, index: 1, word: "Kofler" },
      { entity: "B-PER", score: 0.99, index: 8, word: "Kofler" },
    ];
    const spans = aggregateTokens(text, tokens);
    expect(spans).toHaveLength(2);
    expect(spans[0]!.start).toBe(0);
    expect(spans[1]!.start).toBe(text.lastIndexOf("Kofler"));
  });
});

describe("one-character spans are refused", () => {
  /** Real regression: an ORG group ending in "S.r.l." resolved to the bare "l".
   *  As a redaction needle that matched inside almost every word — 49
   *  replacements on a two-page document — and the post-export check could then
   *  never pass again, so no file could ever be exported. */
  it("drops a span that collapses to a single character", () => {
    // The "l" here sits between two dots, so word-boundary snapping cannot
    // grow it into a real word — exactly the case observed on the fixture.
    const text = "Vertreten durch S.r.l. am Ort.";
    const spans = aggregateTokens(text, [
      { entity: "B-ORG", score: 0.99, index: 1, word: "l" },
    ]);
    expect(spans).toEqual([]);
  });

  it("still keeps a legitimate short entity", () => {
    const text = "Die IBM Deutschland GmbH.";
    const spans = aggregateTokens(text, [
      { entity: "B-ORG", score: 0.99, index: 1, word: "IBM" },
    ]);
    expect(spans.map((s) => s.text)).toEqual(["IBM"]);
  });
});

describe("PII model aggregation (type grouping + given/surname merge)", () => {
  const PII = {
    labelToType: {
      GIVENNAME: "PERSON",
      SURNAME: "PERSON",
      CITY: "ADDRESS",
    } as const,
    grouping: "type" as const,
    mergePersonParts: true,
    minScore: 0.5,
  };

  it("groups B-only subwords of one word into a single entity", () => {
    // This model tags every subword B- and returns pieces with no ## marker.
    const text = "Alessandra Gunsch";
    const spans = aggregateTokens(
      text,
      [
        { entity: "B-GIVENNAME", score: 1, index: 1, word: "A" },
        { entity: "B-GIVENNAME", score: 1, index: 2, word: "less" },
        { entity: "B-GIVENNAME", score: 1, index: 3, word: "andra" },
        { entity: "B-SURNAME", score: 1, index: 4, word: "Gun" },
        { entity: "B-SURNAME", score: 1, index: 5, word: "sch" },
      ],
      PII,
    );
    // Given + surname adjacent -> ONE person, not two identifiers.
    expect(spans).toHaveLength(1);
    expect(spans[0]!.text).toBe("Alessandra Gunsch");
    expect(spans[0]!.type).toBe("PERSON");
  });

  it("keeps two adjacent people separate (given surname given surname)", () => {
    // The identity-safety case: "Mario Rossi Luca Bianchi" must be TWO people,
    // never one run-on span sharing an identifier.
    const text = "Mario Rossi Luca Bianchi";
    const spans = aggregateTokens(
      text,
      [
        { entity: "B-GIVENNAME", score: 1, index: 1, word: "Mario" },
        { entity: "B-SURNAME", score: 1, index: 2, word: "Rossi" },
        { entity: "B-GIVENNAME", score: 1, index: 3, word: "Luca" },
        { entity: "B-SURNAME", score: 1, index: 4, word: "Bianchi" },
      ],
      PII,
    );
    expect(spans.map((s) => s.text)).toEqual(["Mario Rossi", "Luca Bianchi"]);
  });

  it("does not merge a lone surname into the preceding city", () => {
    const text = "Bozen Gunsch";
    const spans = aggregateTokens(
      text,
      [
        { entity: "B-CITY", score: 1, index: 1, word: "Bozen" },
        { entity: "B-SURNAME", score: 1, index: 2, word: "Gunsch" },
      ],
      PII,
    );
    expect(spans.map((s) => `${s.type}:${s.text}`)).toEqual(["ADDRESS:Bozen", "PERSON:Gunsch"]);
  });
});

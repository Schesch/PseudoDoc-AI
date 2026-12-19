/** Gepinnte Browser-Modelle. PII / GLiNER / beide; BERT bleibt Benchmark-Basis. */
import type { EntityType } from "../core/types";
import manifest from "../../scripts/browser-models.json";
import { GLINER_LABELS } from "./gliner";

function pinnedModel(id: string) {
  const entry = manifest.models.find((model) => model.id === id);
  if (!entry) throw new Error(`Modell fehlt im Manifest: ${id}`);
  const downloadBytes = entry.files
    .filter((file) => file.path !== "onnx/model.onnx" && file.path !== "special_tokens_map.json")
    .reduce((sum, file) => sum + file.bytes, 0);
  return { id, revision: entry.revision, downloadBytes, downloadMb: downloadBytes / 1e6 };
}

export type Grouping = "bio" | "type";

export interface AggregationConfig {
  /** Raw label (without the B-/I- prefix) → our neutral type. A label absent
   *  from this map is dropped (e.g. AGE/GENDER — not identifying on their own). */
  readonly labelToType: Readonly<Record<string, EntityType>>;
  /** "bio": a B- prefix begins a new entity. "type": group contiguous tokens of
   *  the same label, ignoring B/I (for models that tag every subword B-). */
  readonly grouping: Grouping;
  /** Merge an adjacent GIVENNAME/TITLE part and SURNAME part into one PERSON.
   *  Only for models that emit given/surname as separate labels. */
  readonly mergePersonParts: boolean;
  /** Tokens below this score are ignored. */
  readonly minScore: number;
}

export interface NerModelSpec extends AggregationConfig {
  readonly precision: "q8" | "fp16-storage/fp32";
  readonly runtime: "token-classification" | "gliner-boundary";
  /** Self-hosted model id under /models/. */
  readonly id: string;
  readonly revision: string;
  readonly downloadBytes: number;
  /** Paketgröße, in der Einrichtung sichtbar. */
  readonly downloadMb: number;
  /** Short human label per locale, for the model picker. */
  readonly label: Record<"de" | "it" | "en", string>;
  /** Raw labels this model produces but we deliberately drop — listed so the
   *  decision doc can state exactly what is ignored, never silently. */
  readonly dropped: readonly string[];
}

/** Allgemeines NER für den optionalen Vergleich, nicht der Standard. */
export const MULTILINGUAL_BERT: NerModelSpec = {
  precision: "q8", runtime: "token-classification",
  ...pinnedModel("Xenova/bert-base-multilingual-cased-ner-hrl"),
  label: {
    de: "Allgemein (Namen, Organisationen, Orte)",
    it: "Generale (nomi, organizzazioni, luoghi)",
    en: "General (names, organizations, places)",
  },
  labelToType: { PER: "PERSON", ORG: "ORGANIZATION", LOC: "ADDRESS" },
  grouping: "bio",
  mergePersonParts: false,
  minScore: 0.5,
  dropped: ["MISC"],
};

/** PII-specialized model — finer categories, but no organization label. */
export const MULTILANG_PII: NerModelSpec = {
  precision: "q8", runtime: "token-classification",
  ...pinnedModel("onnx-community/multilang-pii-ner-ONNX"),
  label: {
    de: "Datenschutz-PII (fein, ohne Organisationen)",
    it: "PII privacy (fine, senza organizzazioni)",
    en: "Privacy PII (fine-grained, no organizations)",
  },
  labelToType: {
    GIVENNAME: "PERSON",
    SURNAME: "PERSON",
    CITY: "ADDRESS",
    STREET: "ADDRESS",
    BUILDINGNUM: "ADDRESS",
    ZIPCODE: "ADDRESS",
    EMAIL: "EMAIL",
    TELEPHONENUM: "PHONE",
    DATE: "DATE",
    TIME: "DATE",
    TAXNUM: "TAX-ID",
    SOCIALNUM: "TAX-ID",
    CREDITCARDNUMBER: "BANK-ACCOUNT",
    IDCARDNUM: "DOCUMENT-ID",
    PASSPORTNUM: "DOCUMENT-ID",
    DRIVERLICENSENUM: "DOCUMENT-ID",
  },
  grouping: "type",
  mergePersonParts: true,
  minScore: 0.5,
  // Not identifying on their own, or better handled by the deterministic
  // validators; dropped to avoid noise. Documented, not silent.
  dropped: ["AGE", "GENDER", "SEX", "TITLE"],
};

export const GLINER_MULTI: NerModelSpec = {
  ...pinnedModel("pseudodoc/gliner2.5-multi-onnx"),
  precision: "fp16-storage/fp32", runtime: "gliner-boundary",
  label: { de: "GLiNER2.5 Multi", it: "GLiNER2.5 Multi", en: "GLiNER2.5 Multi" },
  labelToType: GLINER_LABELS,
  grouping: "type", mergePersonParts: false, minScore: 0.5, dropped: [],
};

export const NER_MODELS: Readonly<Record<string, NerModelSpec>> = {
  "multilingual-bert": MULTILINGUAL_BERT,
  "multilang-pii": MULTILANG_PII,
  "gliner-2.5": GLINER_MULTI,
};

/** Resolve a registry key (or a raw model id) to a spec. */
export function resolveModel(keyOrId: string): NerModelSpec {
  if (Object.hasOwn(NER_MODELS, keyOrId)) return NER_MODELS[keyOrId]!;
  const byId = Object.values(NER_MODELS).find((m) => m.id === keyOrId);
  if (byId) return byId;
  throw new Error(`Unknown NER model: ${keyOrId}`);
}

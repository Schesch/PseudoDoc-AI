/** Neutral, typed entity categories. Matches the identifier types in PLAN.md §4. */
export type EntityType =
  | "PERSON"
  | "ORGANIZATION"
  | "PROJECT"
  | "ADDRESS"
  | "EMAIL"
  | "PHONE"
  | "TAX-ID"
  | "VAT-ID"
  | "BANK-ACCOUNT"
  | "CASE-ID"
  | "DOCUMENT-ID"
  | "VEHICLE-ID"
  | "PROPERTY-ID"
  | "SIGNATURE"
  | "IP"
  | "URL"
  | "DATE"
  | "AMOUNT"
  | "CONFIDENTIAL";

/** Where a span came from. Deterministic validators outrank the NER model. */
export type DetectionSource = "validator" | "ner" | "context" | "manual";

/** A detected span in the source text, addressed by character offset. */
export interface Span {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly type: EntityType;
  readonly source: DetectionSource;
  /** Gepinntes Modell inklusive Revision, sofern KI-generiert. */
  readonly model?: string;
  /** 0..1. Checksum-backed validators score highest. */
  readonly confidence: number;
  /** Present when the type has a checksum (IBAN, Codice Fiscale, Partita IVA, card). */
  readonly checksumValid?: boolean;
}

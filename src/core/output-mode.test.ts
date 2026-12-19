import { describe, expect, it } from "vitest";
import {
  DEFAULT_OUTPUT_MODE,
  docxReplacementFor,
  keepsMapping,
  REDACTION_BLOCK,
  replacementFor,
} from "./output-mode";

const person = { type: "PERSON", label: "PERSON-A" } as const;
const other = { type: "PERSON", label: "PERSON-B" } as const;

describe("output modes", () => {
  it("defaults to the fully redacted copy", () => {
    expect(DEFAULT_OUTPUT_MODE).toBe("redact");
  });

  it("pseudonymize keeps the stable identifier", () => {
    expect(replacementFor("pseudonymize", person)).toBe("PERSON-A");
    expect(replacementFor("pseudonymize", other)).toBe("PERSON-B");
  });

  it("anonymize collapses different people to the same placeholder", () => {
    // This is the whole point: no stable identifier, so the copy cannot be used
    // to link occurrences back together.
    expect(replacementFor("anonymize", person)).toBe("[PERSON]");
    expect(replacementFor("anonymize", other)).toBe("[PERSON]");
  });

  it("redact writes no text at all", () => {
    expect(replacementFor("redact", person)).toBeNull();
  });

  it("DOCX substitutes a fixed-length block for the redacted mode", () => {
    expect(docxReplacementFor("redact", person)).toBe(REDACTION_BLOCK);
    // Fixed length: the mark must not reveal how long the original was.
    expect(docxReplacementFor("redact", { type: "ORGANIZATION", label: "ORGANIZATION-A" })).toBe(
      REDACTION_BLOCK,
    );
  });

  it("only the pseudonymizing mode keeps a way back to the identity", () => {
    expect(keepsMapping("pseudonymize")).toBe(true);
    expect(keepsMapping("anonymize")).toBe(false);
    expect(keepsMapping("redact")).toBe(false);
  });
});

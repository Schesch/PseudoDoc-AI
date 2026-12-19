/** The three output modes (PLAN.md §3). Shared by the PDF and DOCX pipelines so
 *  the rules exist once.
 *
 *  The wording matters as much as the code here:
 *  - "pseudonymize" keeps a stable, project-wide identifier AND a mapping back
 *    to the real person. That mapping is still personal data — this mode is
 *    never to be called "anonymization".
 *  - "anonymize" drops the mapping and every stable identifier; two different
 *    people both become "[PERSON]". Residual context can still re-identify
 *    someone, so the UI warns instead of promising anonymity.
 *  - "redact" leaves no text at all; the removed area is marked black. */
import type { EntityType } from "./types";

export type OutputMode = "anonymize" | "pseudonymize" | "redact";

/** Order shown in the UI. Phase 12k makes complete black redaction the safest default. */
export const OUTPUT_MODES: readonly OutputMode[] = ["redact", "anonymize", "pseudonymize"];
export const DEFAULT_OUTPUT_MODE: OutputMode = "redact";

/** Fixed-length mark. A variable-length one would leak how long the original
 *  string was, which is exactly the kind of residue this tool must not leave. */
export const REDACTION_BLOCK = "████";

export interface Replaceable {
  readonly type: EntityType;
  /** Project-stable neutral identifier, e.g. PERSON-A. */
  readonly label: string;
}

/** What to write where the identifier stood.
 *  `null` means "write nothing" — the redacted mode marks the area visually
 *  instead, which only the PDF pipeline can do. */
export function replacementFor(mode: OutputMode, entity: Replaceable): string | null {
  switch (mode) {
    case "pseudonymize":
      return entity.label;
    case "anonymize":
      return `[${entity.type}]`;
    case "redact":
      return null;
  }
}

/** DOCX has no black rectangles, so the redacted mode writes a block mark.
 *  The original characters are gone either way. */
export function docxReplacementFor(mode: OutputMode, entity: Replaceable): string {
  return replacementFor(mode, entity) ?? REDACTION_BLOCK;
}

/** Does this mode keep a way back to the real identity? */
export const keepsMapping = (mode: OutputMode): boolean => mode === "pseudonymize";

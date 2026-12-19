/** Neutral, project-stable identifier assignment.
 *  The same entity value gets the same label everywhere in a project
 *  (PERSON-A stays PERSON-A across documents). Labels run A..Z, AA, AB, …
 *
 *  This holds real personal data (value -> label) and is therefore the payload
 *  that later gets encrypted into the project file (PLAN.md §7). Pure in-memory
 *  here; crypto lives in a separate module (Phase 6). */
import type { EntityType } from "./types";
import { canonicalDate } from "./date-value";

/** Bijective base-26: 0->A, 25->Z, 26->AA, 27->AB. */
export function toLabel(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export interface MappingEntry {
  readonly type: EntityType;
  /** Original value as first seen (kept for the audit report). */
  readonly value: string;
  readonly label: string;
}

export class ProjectMapping {
  private readonly byKey = new Map<string, MappingEntry>();
  private readonly counters = new Map<EntityType, number>();

  private static key(type: EntityType, value: string): string {
    return `${type}\u0000${type === "DATE" ? canonicalDate(value) ?? normalize(value) : normalize(value)}`;
  }

  /** Stable label for (type, value). Assigns the next free one on first sight. */
  labelFor(type: EntityType, value: string): string {
    const key = ProjectMapping.key(type, value);
    const existing = this.byKey.get(key);
    if (existing) return existing.label;
    const n = this.counters.get(type) ?? 0;
    const label = `${type}-${toLabel(n)}`;
    this.counters.set(type, n + 1);
    this.byKey.set(key, { type, value, label });
    return label;
  }

  entries(): MappingEntry[] {
    return [...this.byKey.values()];
  }

  toJSON(): MappingEntry[] {
    return this.entries();
  }

  static fromJSON(entries: readonly MappingEntry[]): ProjectMapping {
    const m = new ProjectMapping();
    for (const e of entries) {
      m.byKey.set(ProjectMapping.key(e.type, e.value), e);
      // Labels are assigned densely per type, so the count is the next index.
      m.counters.set(e.type, (m.counters.get(e.type) ?? 0) + 1);
    }
    return m;
  }
}

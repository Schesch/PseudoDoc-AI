import { describe, expect, it } from "vitest";
import { ProjectMapping, toLabel } from "./mapping";

describe("toLabel (bijective base-26)", () => {
  it("counts A..Z then AA, AB", () => {
    expect(toLabel(0)).toBe("A");
    expect(toLabel(25)).toBe("Z");
    expect(toLabel(26)).toBe("AA");
    expect(toLabel(27)).toBe("AB");
  });
});

describe("ProjectMapping", () => {
  it("is stable per normalized value and sequences per type", () => {
    const m = new ProjectMapping();
    expect(m.labelFor("PERSON", "Dr. Alessandra Gunsch")).toBe("PERSON-A");
    // whitespace/case differences map to the same entity
    expect(m.labelFor("PERSON", "dr.   alessandra   gunsch")).toBe("PERSON-A");
    expect(m.labelFor("PERSON", "Elena Röggl")).toBe("PERSON-B");
    // counter is per type
    expect(m.labelFor("ORGANIZATION", "Studio X")).toBe("ORGANIZATION-A");
  });

  it("round-trips through JSON and continues the counter", () => {
    const m = new ProjectMapping();
    m.labelFor("PERSON", "A");
    m.labelFor("PERSON", "B");
    const restored = ProjectMapping.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
    expect(restored.labelFor("PERSON", "A")).toBe("PERSON-A"); // preserved
    expect(restored.labelFor("PERSON", "C")).toBe("PERSON-C"); // continues
  });
});

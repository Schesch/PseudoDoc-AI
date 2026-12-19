import { expect, it } from "vitest";
import { canonicalDate } from "./date-value";
import { ProjectMapping } from "./mapping";

it("gruppiert eindeutige DE/IT/EN-Datumsformen ohne Rohtextänderung", () => {
  const mapping = new ProjectMapping();
  for (const date of ["28.08.2026", "2026-08-28", "28 agosto 2026", "28. August 2026", "August 28, 2026", "28/08/2026", "08/28/2026"]) {
    expect(canonicalDate(date)).toBe("2026-08-28");
    expect(mapping.labelFor("DATE", date)).toBe("DATE-A");
  }
  expect(mapping.entries()[0]?.value).toBe("28.08.2026");
  expect(canonicalDate("3. Jänner 2024")).toBe("2024-01-03");
  expect(canonicalDate("29 febbraio 2024")).toBe("2024-02-29");
});

it("rät keine mehrdeutigen oder ungültigen Datumswerte", () => {
  for (const date of ["03/04/2026", "03-04-2026", "29.02.2025", "31.04.2026", "00.01.2026", "01.13.2026", "1.2.26", "2026-08-28T08:00:00Z", "12:30"]) {
    expect(canonicalDate(date)).toBeNull();
  }
});

import { describe, expect, it } from "vitest";
import { dateSpans, propertySpans, tesseraSanitariaSpans, vehicleSpans } from "./recognizers";

const texts = (spans: { text: string }[]) => spans.map((s) => s.text);

describe("date detection", () => {
  it("finds numeric dates in DE/IT formats", () => {
    expect(texts(dateSpans("Vertrag vom 12.03.2025 und 2025-03-12."))).toEqual([
      "12.03.2025",
      "2025-03-12",
    ]);
  });
  it("finds textual dates in DE/IT/EN", () => {
    expect(dateSpans("geboren am 3. Jänner 1980").some((s) => /Jänner/.test(s.text))).toBe(true);
    expect(dateSpans("nato il 3 gennaio 1980").some((s) => /gennaio/.test(s.text))).toBe(true);
    expect(dateSpans("born on January 3, 1980").some((s) => /January/.test(s.text))).toBe(true);
  });
  it("does not flag a plain number pair", () => {
    expect(dateSpans("Position 12/03 der Liste")).toEqual(
      // 12/03 has no year -> not matched by the numeric date pattern
      [],
    );
  });
});

describe("Südtirol land-register / cadastre", () => {
  it("finds parcel refs and Einlagezahl", () => {
    const t = "Eingetragen unter P.ed. 123 und P.f. 456/2, EZ 789.";
    expect(texts(propertySpans(t)).map((s) => s.replace(/\s+/g, " "))).toEqual([
      "P.ed. 123",
      "P.f. 456/2",
      "EZ 789",
    ]);
  });
});

describe("vehicle plates", () => {
  it("finds an Italian/South-Tyrolean plate", () => {
    expect(vehicleSpans("Fahrzeug BZ 456 CD gemeldet.").some((s) => /BZ\s?456\s?CD/.test(s.text))).toBe(
      true,
    );
  });
  it("finds a German dashed plate", () => {
    expect(vehicleSpans("PKW M-AB 1234").some((s) => /M-AB/.test(s.text))).toBe(true);
  });
});

describe("Tessera Sanitaria", () => {
  it("matches a 20-digit health card number", () => {
    expect(texts(tesseraSanitariaSpans("TS 80380800301234567890 gültig"))).toEqual([
      "80380800301234567890",
    ]);
  });
  it("ignores shorter numbers", () => {
    expect(tesseraSanitariaSpans("Betrag 12345")).toEqual([]);
  });
});

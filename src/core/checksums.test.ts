import { describe, expect, it } from "vitest";
import {
  codiceFiscaleControlChar,
  codiceFiscaleIsValid,
  ibanIsValid,
  luhnIsValid,
  partitaIvaIsValid,
} from "./checksums";

describe("checksums", () => {
  it("Luhn accepts a valid card and rejects a corrupted one", () => {
    expect(luhnIsValid("4111 1111 1111 1111")).toBe(true);
    expect(luhnIsValid("4111 1111 1111 1121")).toBe(false);
  });

  it("IBAN mod-97 (canonical ECBS test IBAN)", () => {
    expect(ibanIsValid("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(ibanIsValid("DE89 3704 0044 0532 0130 01")).toBe(false);
  });

  it("Codice Fiscale control char (RSSMRA85T10A562 -> S)", () => {
    expect(codiceFiscaleControlChar("RSSMRA85T10A562")).toBe("S");
    expect(codiceFiscaleIsValid("RSSMRA85T10A562S")).toBe(true);
    expect(codiceFiscaleIsValid("RSSMRA85T10A562X")).toBe(false);
  });

  it("Partita IVA mod-10 (self-consistent construct + reject)", () => {
    const check = (first10: string): string => {
      let sum = 0;
      for (let i = 0; i < 10; i++) {
        let d = first10.charCodeAt(i) - 48;
        if (i % 2 === 1) {
          d *= 2;
          if (d > 9) d -= 9;
        }
        sum += d;
      }
      return String((10 - (sum % 10)) % 10);
    };
    const valid = "0214583021" + check("0214583021");
    expect(partitaIvaIsValid(valid)).toBe(true);
    const wrong = valid.slice(0, 10) + String((Number(valid[10]) + 1) % 10);
    expect(partitaIvaIsValid(wrong)).toBe(false);
  });
});

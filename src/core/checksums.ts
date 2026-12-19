/** Pure checksum validators for structured identifiers. No I/O, no dependencies.
 *  These decide detection *confidence*, not detection itself — a checksum-invalid
 *  but well-formed ID is still flagged (typos / OCR), just at lower confidence. */

/** Luhn (payment cards). Expects a 12–19 digit string (separators stripped). */
export function luhnIsValid(input: string): boolean {
  const s = input.replace(/\D/g, "");
  if (s.length < 12 || s.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = s.length - 1; i >= 0; i--) {
    let d = s.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** IBAN mod-97 (ISO 13616). Accepts spaces; validates structure + checksum. */
export function ibanIsValid(input: string): boolean {
  const iban = input.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const chunk =
      ch >= "A" && ch <= "Z" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const dch of chunk) {
      remainder = (remainder * 10 + (dch.charCodeAt(0) - 48)) % 97;
    }
  }
  return remainder === 1;
}

// --- Italian Codice Fiscale control character (16th char) ---
const CF_ODD_VALUES = [
  1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10,
  22, 25, 24, 23,
];
const CF_ODD: Record<string, number> = {};
const CF_EVEN: Record<string, number> = {};
for (let i = 0; i < 10; i++) {
  CF_ODD[String(i)] = CF_ODD_VALUES[i]!;
  CF_EVEN[String(i)] = i;
}
for (let i = 0; i < 26; i++) {
  const letter = String.fromCharCode(65 + i);
  CF_ODD[letter] = CF_ODD_VALUES[i]!;
  CF_EVEN[letter] = i;
}

/** Compute the expected 16th control character from the first 15 chars. */
export function codiceFiscaleControlChar(first15: string): string {
  const s = first15.toUpperCase();
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const ch = s[i]!;
    // 1-indexed odd positions are the 0-indexed even ones.
    sum += (i % 2 === 0 ? CF_ODD : CF_EVEN)[ch] ?? 0;
  }
  return String.fromCharCode(65 + (sum % 26));
}

export function codiceFiscaleIsValid(cf: string): boolean {
  const s = cf.toUpperCase();
  if (!/^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(s)) return false;
  return codiceFiscaleControlChar(s.slice(0, 15)) === s[15];
}

/** Italian Partita IVA: 11 digits, Luhn-like mod-10 over all 11. */
export function partitaIvaIsValid(input: string): boolean {
  const s = input.replace(/\D/g, "");
  if (!/^\d{11}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    let d = s.charCodeAt(i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

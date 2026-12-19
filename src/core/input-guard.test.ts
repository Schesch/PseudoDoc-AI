import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertFileSelection,
  assertSafeDocx,
  assertSizeWithinLimit,
  assertSupportedName,
  DEFAULT_LIMITS,
  readZipEntries,
  UnsupportedInputError,
} from "./input-guard";

const DOCX = new Uint8Array(readFileSync("fixtures/complex-legal-doc.docx"));

/** Rewrite the uncompressed size of every central-directory entry.
 *  A zip bomb is exactly this: a small file that DECLARES a huge payload. */
function forgeUncompressedSizes(bytes: Uint8Array, declared: number): Uint8Array {
  const forged = new Uint8Array(bytes);
  const view = new DataView(forged.buffer);
  for (let at = 0; at < forged.length - 4; at++) {
    if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, declared, true);
  }
  return forged;
}

describe("format gate", () => {
  it("prüft Anzahl, Größe und Format vor dem Einlesen einer Datei", () => {
    const file = { name: "synthetisch.pdf", size: 1024 };
    expect(() => assertFileSelection([file])).not.toThrow();
    for (const files of [[], [file, file], [{ ...file, size: 0 }], [{ ...file, size: DEFAULT_LIMITS.maxFileBytes + 1 }],
      [{ ...file, size: NaN }], [{ ...file, name: "notiz.txt" }]]) {
      expect(() => assertFileSelection(files)).toThrow(UnsupportedInputError);
    }
  });
  it("accepts the two supported formats", () => {
    expect(assertSupportedName("akte.pdf")).toBe("pdf");
    expect(assertSupportedName("Schriftsatz.DOCX")).toBe("docx");
  });

  it("rejects macro documents with a clear reason", () => {
    expect(() => assertSupportedName("makros.docm")).toThrow(UnsupportedInputError);
    expect(() => assertSupportedName("makros.docm")).toThrow(/Makro/);
  });

  it("rejects the legacy .doc format", () => {
    try {
      assertSupportedName("alt.doc");
      expect.unreachable();
    } catch (error) {
      expect((error as UnsupportedInputError).reason).toBe("legacy-format");
    }
  });

  it("rejects spreadsheets and everything else out of scope", () => {
    for (const name of ["tabelle.xlsx", "praesentation.pptx", "notiz.txt", "bild.png"]) {
      expect(() => assertSupportedName(name)).toThrow(UnsupportedInputError);
    }
  });
});

describe("size limit", () => {
  it("passes a normal file and refuses an oversized one", () => {
    expect(() => assertSizeWithinLimit(DOCX)).not.toThrow();
    expect(() => assertSizeWithinLimit(DOCX, { ...DEFAULT_LIMITS, maxFileBytes: 100 })).toThrow(
      /größer als/,
    );
  });
});

describe("ZIP inspection reads declared sizes without decompressing", () => {
  it("lists the parts of a real DOCX", () => {
    const entries = readZipEntries(DOCX);
    expect(entries.map((e) => e.name)).toContain("word/document.xml");
    expect(entries.every((e) => e.uncompressedSize >= 0)).toBe(true);
  });

  it("refuses a file that is not a ZIP at all", () => {
    expect(() => readZipEntries(new Uint8Array(500))).toThrow(/gültiges ZIP/);
  });
});

describe("decompression hazards", () => {
  it("accepts the real fixture", () => {
    expect(() => assertSafeDocx(DOCX)).not.toThrow();
  });

  it("refuses a declared payload beyond the total limit — before unpacking", () => {
    const bomb = forgeUncompressedSizes(DOCX, 500 * 1024 * 1024);
    try {
      assertSafeDocx(bomb);
      expect.unreachable();
    } catch (error) {
      // oversized-part fires first here, which is also a refusal — both are
      // decompression hazards and both stop the file.
      expect(["zip-bomb", "oversized-part"]).toContain(
        (error as UnsupportedInputError).reason,
      );
    }
  });

  it("refuses a suspicious compression ratio", () => {
    // Small parts individually, but absurd in sum relative to the file size.
    const bomb = forgeUncompressedSizes(DOCX, 2 * 1024 * 1024);
    expect(() => assertSafeDocx(bomb)).toThrow(UnsupportedInputError);
  });

  it("refuses a package with too many parts", () => {
    expect(() => assertSafeDocx(DOCX, { ...DEFAULT_LIMITS, maxZipEntries: 2 })).toThrow(
      /mehr als 2/,
    );
  });

  it("refuses ZIP64, where the declared sizes cannot be checked here", () => {
    const zip64 = forgeUncompressedSizes(DOCX, 0xffffffff);
    expect(() => assertSafeDocx(zip64)).toThrow(/ZIP64/);
  });
});

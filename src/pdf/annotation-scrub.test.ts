import { describe, expect, it } from "vitest";
import { MuPdfEngine } from "./mupdf-engine";
import { hasActiveContent } from "./scrub";

/** Adversarial verification found two annotation surfaces that a per-type
 *  filter (keep Link/Widget, drop the rest) missed and that survived a
 *  "clean" export:
 *   - a Popup annotation that is orphaned or parented to a KEPT Link —
 *     getAnnotations() does not enumerate Popup subtypes, so the per-page
 *     strip never saw it;
 *   - a Link annotation whose /A JavaScript action carries PII — Link was
 *     kept, and detectActiveContent only looked at document/page level.
 *  The fix drops the entire /Annots array after placeholders are baked. These
 *  tests build the exact surfaces by hand and prove nothing survives. All
 *  markers are invented (constraint 9). */
function rawPdf(objects: Record<number, string>, count: number): Uint8Array {
  let out = "%PDF-1.7\n";
  const offsets: Record<number, number> = {};
  for (let i = 1; i <= count; i++) {
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = out.length;
  out += `xref\n0 ${count + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= count; i++) out += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  out += `trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

const raw = (bytes: Uint8Array, needle: string): boolean =>
  Buffer.from(bytes).toString("latin1").includes(needle);

describe("annotation-surface scrub (adversarial regressions)", () => {
  it("removes a Popup annotation getAnnotations() never enumerates", () => {
    const LINK = 5;
    const bytes = rawPdf(
      {
        1: `<< /Type /Catalog /Pages 2 0 R >>`,
        2: `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
        3:
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R ` +
          `/Annots [${LINK} 0 R 6 0 R 7 0 R] >>`,
        4: `<< /Length 30 >>\nstream\nBT /F1 12 Tf 20 150 Td () Tj ET\nendstream`,
        5: `<< /Type /Annot /Subtype /Link /Rect [20 150 200 170] >>`,
        6: `<< /Type /Annot /Subtype /Popup /Rect [20 20 200 90] /Contents (POPUP-ORPHAN-7101) >>`,
        7: `<< /Type /Annot /Subtype /Popup /Rect [20 90 200 130] /Contents (POPUP-ONLINK-7102) /Parent ${LINK} 0 R >>`,
      },
      7,
    );
    const doc = new MuPdfEngine().open(bytes);
    const { bytes: out } = doc.redactAndExport([]);
    doc.destroy();
    expect(raw(out, "POPUP-ORPHAN-7101")).toBe(false);
    expect(raw(out, "POPUP-ONLINK-7102")).toBe(false);
  }, 60000);

  it("removes a Link /A JavaScript action carrying PII, and reports no active content", () => {
    const bytes = rawPdf(
      {
        1: `<< /Type /Catalog /Pages 2 0 R >>`,
        2: `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
        3: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Annots [5 0 R] >>`,
        4: `<< /Length 30 >>\nstream\nBT /F1 12 Tf 20 150 Td () Tj ET\nendstream`,
        5:
          `<< /Type /Annot /Subtype /Link /Rect [20 150 200 170] ` +
          `/A << /S /JavaScript /JS (app.alert\\('LINKJS-7103'\\);) >> >>`,
      },
      5,
    );
    const doc = new MuPdfEngine().open(bytes);
    const { bytes: out } = doc.redactAndExport([]);
    doc.destroy();
    expect(raw(out, "LINKJS-7103")).toBe(false);
    expect(hasActiveContent(out)).toBe(false);
  }, 60000);
});

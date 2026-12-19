/** Eingangsprüfung; die WebApp lehnt verschlüsselte und signierte Dateien ab. */
import * as mupdf from "mupdf";
import { UnsupportedInputError } from "../core/input-guard";

export interface PdfInspection {
  readonly pageCount: number;
  /** Signature form fields found. Redaction will break their validity. */
  readonly signatureFields: number;
}

export function inspectPdf(bytes: Uint8Array): PdfInspection {
  let document: mupdf.PDFDocument;
  try {
    document = mupdf.Document.openDocument(bytes, "application/pdf") as mupdf.PDFDocument;
  } catch {
    throw new UnsupportedInputError(
      "malformed",
      "Die PDF-Datei konnte nicht gelesen werden — sie ist beschädigt oder kein PDF.",
    );
  }

  try {
    if (document.needsPassword()) {
      // Refused rather than prompted for: an encrypted document usually also
      // restricts what may be done with it, and the MVP does not handle that.
      throw new UnsupportedInputError(
        "password-protected",
        "Passwortgeschützte PDF-Dateien werden nicht verarbeitet — bitte eine ungeschützte Fassung verwenden.",
      );
    }

    let pageCount: number;
    try {
      pageCount = document.countPages();
    } catch {
      throw new UnsupportedInputError("malformed", "Die Seitenstruktur der PDF ist beschädigt.");
    }

    let signatureFields = 0, visited = 0;
    const root = document.getTrailer().get("Root");
    const inspectFields = (fields: mupdf.PDFObject, depth: number): void => {
      if (depth > 64) throw new UnsupportedInputError("malformed", "Formularstruktur zu komplex.");
      for (let i = 0; i < fields.length; i++) {
        if (++visited > 10_000) throw new UnsupportedInputError("malformed", "Zu viele Formularfelder.");
        const field = fields.get(i);
        if (field.get("FT").asName() === "Sig") signatureFields++;
        inspectFields(field.get("Kids"), depth + 1);
      }
    };
    const form = root.get("AcroForm"), permissions = root.get("Perms");
    if (!form.isNull()) inspectFields(form.get("Fields"), 0);
    if (!permissions.isNull() && !permissions.get("DocMDP").isNull()) signatureFields++;
    // Auch fehlerhaft vom Formularbaum getrennte sichtbare Signaturwidgets sperren.
    for (let index = 0; index < pageCount && signatureFields === 0; index++) {
      const page = document.loadPage(index);
      try {
        for (const widget of page.getWidgets()) {
          if (widget.getFieldType().toLowerCase().includes("signature")) signatureFields++;
        }
      } finally { page.destroy(); }
    }
    return { pageCount, signatureFields };
  } finally {
    document.destroy();
  }
}

/** Removal of hidden PDF surfaces that a text/box redaction never touches
 *  (PLAN.md §11): XMP metadata, embedded files/attachments, comment
 *  annotations, interactive form values, active content (JavaScript/actions),
 *  and outlines/bookmarks. Every one of these can carry cleartext PII that
 *  survives a perfect on-page scrub.
 *
 *  The API used here was verified empirically against mupdf 1.28. Two rules run
 *  through all of it:
 *
 *  1. A structural delete only UNLINKS an object; its bytes (and any marker in
 *     them) linger until a garbage-collected save. So a scrub is only complete
 *     after saveToBuffer("garbage=compact,sanitize=yes"), and any check must
 *     read the RAW saved bytes, not just walk the object graph.
 *  2. Order matters around baked placeholders: this product's redaction
 *     placeholders are FreeText annotations that get baked into page content.
 *     Foreign comment annotations must be stripped BEFORE our placeholders are
 *     added and baked — otherwise a blanket bake would burn their text into the
 *     visible page, the exact opposite of removal. stripForeignAnnotations is
 *     therefore called per page before placeholders exist. */
import * as mupdf from "mupdf";

/** Annotation subtypes that never carry a free-text comment and must survive:
 *  Link is navigation, Widget belongs to the AcroForm surface (removed there). */
const KEPT_ANNOTATION_TYPES = new Set(["Link", "Widget"]);

/** Strip every foreign markup annotation (sticky notes, free-text comments,
 *  highlights, stamps, file attachments …) from one page.
 *
 *  MUST be called before this product adds its own FreeText placeholders, so it
 *  only ever removes content that came in with the document. The handles are
 *  snapshotted first: deleting inside a live getAnnotations() iterator mutates
 *  the list and skips every other entry (a real bug observed in mupdf 1.28). */
export function stripForeignAnnotations(page: mupdf.PDFPage): number {
  const doomed = page
    .getAnnotations()
    .filter((annotation) => !KEPT_ANNOTATION_TYPES.has(annotation.getType()));
  for (const annotation of doomed) page.deleteAnnotation(annotation);
  return doomed.length;
}

/** Remove the document-level hidden surfaces. Call after redaction + baking,
 *  before the final garbage-collected save. Widgets are stripped here (not in
 *  stripForeignAnnotations) because they belong to the AcroForm being deleted. */
export function scrubDocumentSurfaces(doc: mupdf.PDFDocument): void {
  const root = doc.getTrailer().get("Root");

  // 1) XMP metadata stream (Root/Metadata) — independent of the Info dict.
  const metadata = root.get("Metadata");
  if (metadata && !metadata.isNull()) {
    const objNum = metadata.asIndirect();
    root.delete("Metadata");
    if (objNum > 0) doc.deleteObject(objNum);
  }

  // 2) Embedded files / attachments via the Names/EmbeddedFiles name tree.
  //    (FileAttachment annotations are already gone via stripForeignAnnotations,
  //     but scrubbing is idempotent and self-contained.)
  const names = root.get("Names");
  if (names && names.isDictionary()) {
    names.delete("EmbeddedFiles");
    // 4) Document-level JavaScript lives in the same Names dict.
    names.delete("JavaScript");
    let empty = true;
    names.forEach(() => {
      empty = false;
    });
    if (empty) root.delete("Names");
  }

  // 3) Interactive form: drop the AcroForm dictionary. Its field values (/V,
  //    /DV) live in the widget annotations removed below.
  root.delete("AcroForm");

  // Drop the ENTIRE per-page /Annots array. By this point our own redaction
  // placeholders are baked into page content (not annotations), so nothing we
  // want to keep is here. This removes — in one stroke — form widgets (/V,/DV),
  // orphan or Link-parented Popups that getAnnotations() never enumerates,
  // Link annotations whose /A or /AA can carry a JavaScript action with PII,
  // and any annotation subtype a per-type filter would miss. Adversarial
  // verification proved a surviving Popup and a Link-borne JS action when only
  // Widgets were filtered here.
  for (let i = 0; i < doc.countPages(); i++) {
    const pageObj = doc.loadPage(i).getObject();
    if (pageObj.get("Annots") && !pageObj.get("Annots").isNull()) pageObj.delete("Annots");
  }

  // 4) Active content: OpenAction (only if it is an action dict — an array is a
  //    benign navigation destination), document /AA, page /AA. (Names/JavaScript
  //    handled above.)
  const openAction = root.get("OpenAction");
  if (openAction && openAction.isDictionary()) root.delete("OpenAction");
  root.delete("AA");
  for (let i = 0; i < doc.countPages(); i++) {
    const pageObj = doc.loadPage(i).getObject();
    const pageAA = pageObj.get("AA");
    if (pageAA && pageAA.isDictionary()) pageObj.delete("AA");
  }

  // 5) Outlines / bookmarks, and the PageMode that points at them.
  root.delete("Outlines");
  const pageMode = root.get("PageMode");
  if (pageMode && !pageMode.isNull() && pageMode.isName() && pageMode.asName() === "UseOutlines") {
    root.delete("PageMode");
  }
}

export interface ActiveContentReport {
  readonly openAction: boolean;
  readonly documentActions: boolean;
  readonly documentJavaScript: boolean;
  readonly pageActions: boolean;
  readonly any: boolean;
}

/** Does the document still carry executable/active content? Run on the
 *  RE-PARSED exported bytes: if this is still true after a scrub, the export
 *  must NOT be delivered (fail-closed, constraint 7). An OpenAction that is an
 *  array is a plain destination and does not count. */
export function detectActiveContent(doc: mupdf.PDFDocument): ActiveContentReport {
  const root = doc.getTrailer().get("Root");
  const openAction = root.get("OpenAction").isDictionary();
  const documentActions = root.get("AA").isDictionary();
  const namesNode = root.get("Names");
  const documentJavaScript = namesNode.isDictionary() && namesNode.get("JavaScript").isDictionary();
  let pageActions = false;
  for (let i = 0; i < doc.countPages(); i++) {
    const pageObj = doc.loadPage(i).getObject();
    if (pageObj.get("AA").isDictionary()) {
      pageActions = true;
      break;
    }
    // Annotation-level actions: a Link/Widget /A or /AA can hold a JavaScript
    // action. Post-check net — the scrub drops all annotations, so this should
    // never fire on delivered bytes, but it defends the delivery gate directly.
    const annots = pageObj.get("Annots");
    if (annots && annots.isArray()) {
      for (let j = 0; j < annots.length; j++) {
        const annotation = annots.get(j);
        if (annotation.get("A").isDictionary() || annotation.get("AA").isDictionary()) {
          pageActions = true;
          break;
        }
      }
      if (pageActions) break;
    }
  }
  const any = openAction || documentActions || documentJavaScript || pageActions;
  return { openAction, documentActions, documentJavaScript, pageActions, any };
}

/** Post-export fail-closed net: re-parse the produced bytes and report whether
 *  active content survived the scrub. If true, the file must NOT be delivered
 *  (constraint 7) — a scrub that left executable content behind is not clean. */
export function hasActiveContent(bytes: Uint8Array): boolean {
  const doc = mupdf.Document.openDocument(bytes, "application/pdf") as mupdf.PDFDocument;
  try {
    return detectActiveContent(doc).any;
  } finally {
    doc.destroy();
  }
}

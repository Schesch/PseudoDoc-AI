/** INDEPENDENT verifier: extract text + metadata with pdfjs (a different engine
 *  than the one that did the redaction). Used by the post-export check and by
 *  tests to prove content is truly gone, not just visually covered. */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface ExtractedPdf {
  readonly text: string;
  readonly metadata: string;
}

export async function extractPdf(bytes: Uint8Array): Promise<ExtractedPdf> {
  // pdfjs takes ownership of `data` and detaches its ArrayBuffer, so hand it a
  // throwaway copy — callers keep their bytes usable afterwards.
  const doc = await getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((it) => it.str ?? "").join(" ") + " ";
  }
  const md = await doc.getMetadata();
  const metadata = md.info ? Object.values(md.info).map(String).join(" ") : "";
  await doc.destroy?.();
  return { text, metadata };
}

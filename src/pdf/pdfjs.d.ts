/** Minimal ambient type for the pdfjs legacy Node build (no bundled types on
 *  this subpath). Only what the independent verifier uses. */
declare module "pdfjs-dist/legacy/build/pdf.mjs" {
  export function getDocument(src: {
    data: Uint8Array;
    isEvalSupported?: boolean;
  }): { promise: Promise<PdfjsDocument> };

  interface PdfjsDocument {
    numPages: number;
    getPage(index: number): Promise<PdfjsPage>;
    getMetadata(): Promise<{ info?: Record<string, unknown> }>;
    destroy?(): Promise<void>;
    cleanup?(): Promise<void>;
  }
  interface PdfjsPage {
    getTextContent(): Promise<{ items: Array<{ str?: string }> }>;
  }
}

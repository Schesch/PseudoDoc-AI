/** Glue: run the full detection path over every page and collect the literal
 *  strings to redact. The options (which models, which entity types) come from
 *  the user's entity selection (PLAN.md §12). */
import { detectAll, type DetectionOptions } from "../detect/pipeline";
import type { NerRecognizer } from "../detect/ner";
import type { Span } from "../core/types";
import type { PdfDocument } from "./engine";

export interface PageDetection {
  readonly page: number;
  readonly spans: Span[];
}

export async function detectPages(
  doc: PdfDocument,
  nerOrOptions?: NerRecognizer | DetectionOptions,
  progress?: { start: (page: number) => void; done: (page: number, spans: readonly Span[]) => void | Promise<void> },
): Promise<PageDetection[]> {
  const pages: PageDetection[] = [];
  for (let page = 0; page < doc.pageCount(); page++) {
    progress?.start(page);
    const spans = await detectAll(doc.pageText(page), nerOrOptions);
    await progress?.done(page, spans);
    pages.push({ page, spans });
  }
  return pages;
}

export async function detectNeedles(
  doc: PdfDocument,
  nerOrOptions?: NerRecognizer | DetectionOptions,
): Promise<string[]> {
  const needles = new Set<string>();
  for (const { spans } of await detectPages(doc, nerOrOptions)) {
    for (const span of spans) needles.add(span.text);
  }
  return [...needles];
}

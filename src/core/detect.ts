/** Compose all deterministic recognizers into one pass over the text.
 *  NER spans are produced separately (Web Worker) and combined via mergeSpans. */
import {
  bankCodeSpans,
  cardSpans,
  caseIdSpans,
  codiceFiscaleSpans,
  dateSpans,
  documentIdSpans,
  emailSpans,
  ibanSpans,
  ipSpans,
  partitaIvaSpans,
  phoneSpans,
  projectSpans,
  propertySpans,
  tesseraSanitariaSpans,
  urlSpans,
  vehicleSpans,
} from "./recognizers";
import type { Span } from "./types";

export function detectDeterministic(text: string): Span[] {
  return [
    ...emailSpans(text),
    ...ibanSpans(text),
    ...bankCodeSpans(text),
    ...cardSpans(text),
    ...codiceFiscaleSpans(text),
    ...partitaIvaSpans(text),
    ...ipSpans(text),
    ...urlSpans(text),
    ...caseIdSpans(text),
    ...documentIdSpans(text),
    ...phoneSpans(text),
    ...dateSpans(text),
    ...projectSpans(text),
    ...propertySpans(text),
    ...vehicleSpans(text),
    ...tesseraSanitariaSpans(text),
  ];
}

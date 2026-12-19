/** Split page text into model-sized chunks.
 *
 *  The NER model has a 512-token window; a real case file page exceeds it. We
 *  split at sentence/line boundaries so an entity is never cut in half, and we
 *  keep each chunk's offset so predicted spans map back to exact page
 *  positions — an off-by-one here would redact the wrong characters. */

export interface TextChunk {
  readonly text: string;
  /** Character offset of this chunk inside the original text. */
  readonly offset: number;
}

/** Conservative default: multilingual BERT averages well under 4 chars/token,
 *  so ~1000 characters stays clear of the 512-token limit. */
const DEFAULT_MAX_CHARS = 1000;
/** Overlap used only when a single sentence must be hard-split. */
const HARD_SPLIT_OVERLAP = 60;

interface Range {
  start: number;
  end: number;
}

/** Segment at sentence ends and newlines, keeping every character. */
function splitSegments(text: string): Range[] {
  const segments: Range[] = [];
  const boundary = /[.!?…]\s+|\n+/g;
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(text)) !== null) {
    const end = match.index + match[0].length;
    if (end > start) segments.push({ start, end });
    start = end;
  }
  if (start < text.length) segments.push({ start, end: text.length });
  return segments;
}

export function chunkText(text: string, maxChars = DEFAULT_MAX_CHARS): TextChunk[] {
  if (!text) return [];
  const chunks: TextChunk[] = [];
  const push = (start: number, end: number): void => {
    if (end > start) chunks.push({ text: text.slice(start, end), offset: start });
  };

  let current: Range | null = null;
  for (const segment of splitSegments(text)) {
    // A single sentence longer than the window: hard-split it with overlap so
    // an entity straddling the cut still appears whole in one piece.
    if (segment.end - segment.start > maxChars) {
      if (current) {
        push(current.start, current.end);
        current = null;
      }
      for (let at = segment.start; at < segment.end; at += maxChars - HARD_SPLIT_OVERLAP) {
        push(at, Math.min(at + maxChars, segment.end));
        if (at + maxChars >= segment.end) break;
      }
      continue;
    }
    if (!current) {
      current = { ...segment };
    } else if (segment.end - current.start <= maxChars) {
      current.end = segment.end;
    } else {
      push(current.start, current.end);
      current = { ...segment };
    }
  }
  if (current) push(current.start, current.end);
  return chunks;
}

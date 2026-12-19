/** Explizite UTF-16-Vorkommen. Ungültige/überlappende Entscheidungen nie still korrigieren. */
export interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly replacement: string;
}

export function applyTextEdits(text: string, edits: readonly TextEdit[]): string {
  let result = text;
  let boundary = text.length;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    if (!Number.isInteger(edit.start) || !Number.isInteger(edit.end) || edit.start < 0 ||
      edit.end <= edit.start || edit.end > boundary || text.slice(edit.start, edit.end) !== edit.text) {
      throw new Error("Textentscheidung ist überlappend oder passt nicht zum Original");
    }
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
    boundary = edit.start;
  }
  return result;
}

import { expect, it } from "vitest";
import { applyTextEdits } from "./text-edits";

it("ersetzt nur ausgewählte Positionen und verweigert überlappende/veraltete Entscheidungen", () => {
  const edit = { start: 6, end: 10, text: "Nora", replacement: "[PERSON]" };
  expect(applyTextEdits("Nora, Nora", [edit])).toBe("Nora, [PERSON]");
  expect(() => applyTextEdits("Nora, Nora", [edit, edit])).toThrow("überlappend");
  expect(() => applyTextEdits("Nora, Mara", [edit])).toThrow("Original");
});

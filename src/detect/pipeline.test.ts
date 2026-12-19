import { describe, expect, it } from "vitest";
import { detectAll, detectWithNer } from "./pipeline";
import type { NerRecognizer } from "./ner";
import { ProjectMapping } from "../core/mapping";
import type { Span } from "../core/types";

/** Stub recognizer: finds a fixed name in whatever chunk it is handed and
 *  reports it in CHUNK-LOCAL coordinates — exactly how the real model behaves.
 *  The pipeline must lift those into full-text coordinates. */
function stubNer(needle: string): NerRecognizer {
  return {
    async detect(text: string): Promise<Span[]> {
      const spans: Span[] = [];
      let from = 0;
      for (;;) {
        const at = text.indexOf(needle, from);
        if (at === -1) break;
        spans.push({
          start: at,
          end: at + needle.length,
          text: needle,
          type: "PERSON",
          source: "ner",
          confidence: 0.9,
        });
        from = at + 1;
      }
      return spans;
    },
  };
}

describe("detectWithNer", () => {
  it("verwirft eine verspätete Worker-Antwort nach Dateiwechsel", async () => {
    const controller = new AbortController();
    let finish!: (spans: Span[]) => void;
    let calls = 0;
    const ner: NerRecognizer = {
      detect: async () => {
        calls++;
        return new Promise((resolve) => { finish = resolve; });
      },
    };
    const result = detectWithNer("Ein langer Satz. ".repeat(200), ner, controller.signal);
    const rejected = expect(result).rejects.toThrow();
    controller.abort();
    finish([]);
    await rejected;
    expect(calls).toBe(1);
  });
  it("lifts chunk-local offsets into full-text coordinates", async () => {
    const filler = "Dies ist ein Fülltext ohne Namen darin. ".repeat(40); // forces chunking
    const text = `${filler}Am Ende erscheint Elena Röggl als Partei.`;
    const spans = await detectWithNer(text, stubNer("Elena Röggl"));
    expect(spans).toHaveLength(1);
    const span = spans[0]!;
    expect(span.start).toBe(text.indexOf("Elena Röggl"));
    expect(text.slice(span.start, span.end)).toBe("Elena Röggl");
  });

  it("finds the same name in several chunks", async () => {
    const filler = "Fülltext ohne Namen. ".repeat(60);
    const text = `Elena Röggl beginnt. ${filler}Elena Röggl schliesst ab.`;
    const spans = await detectWithNer(text, stubNer("Elena Röggl"));
    expect(spans).toHaveLength(2);
    expect(spans[0]!.start).toBe(0);
    expect(spans[1]!.start).toBe(text.lastIndexOf("Elena Röggl"));
  });
});

describe("detectAll", () => {
  it("zählt Abschnitte erst nach beiden Modellen und meldet innere Fenster", async () => {
    const progress: import("./pipeline").DetectionProgress[] = [];
    const ner: NerRecognizer = { async detect(_text, run) {
      expect(run?.signal).toBeInstanceOf(AbortSignal);
      run?.onProgress?.(0, 2);
      run?.onProgress?.(1, 2);
      return [];
    } };
    await detectAll("Ein erfundener Satz. ".repeat(160), {
      recognizers: [ner, ner], signal: new AbortController().signal, onProgress: (event) => progress.push(event),
    });
    expect(progress.filter((p) => p.model === 1).every((p) => p.completedChunks === 0)).toBe(true);
    expect(progress.some((p) => p.window === 1 && p.windows === 2)).toBe(true);
    expect(progress.at(-1)!.completedChunks).toBe(progress.at(-1)!.chunks);
    expect(progress.at(-1)!.chunks).toBeGreaterThan(1);
  });
  it("runs validators without a model", async () => {
    const spans = await detectAll("Mail an a.gunsch@brunner-invent.it bitte.");
    expect(spans.map((s) => s.type)).toContain("EMAIL");
  });

  it("combines validators and NER", async () => {
    const text = "Elena Röggl schreibt an a.gunsch@brunner-invent.it.";
    const spans = await detectAll(text, stubNer("Elena Röggl"));
    const types = spans.map((s) => s.type);
    expect(types).toContain("PERSON");
    expect(types).toContain("EMAIL");
  });

  it("selects dates in the editor and respects an explicit type filter", async () => {
    const text =
      "Der Vertrag vom 15.03.2025 läuft bis 01/02/2026 über 12.500,00 EUR, " +
      "Rate € 3.200 monatlich, Kündigungsfrist 3 Monate.";
    const defaults=await detectAll(text);
    expect(defaults.filter(s=>s.type==="DATE").map(s=>s.text)).toEqual(["15.03.2025","01/02/2026"]);
    expect(defaults.some(s=>s.type==="AMOUNT")).toBe(false);
    const withoutDates = await detectAll(text, {
      allowedTypes: new Set(["PERSON", "ORGANIZATION", "ADDRESS", "EMAIL"]),
    });
    expect(withoutDates.map((s) => s.type)).not.toContain("DATE");
    expect(withoutDates.map((s) => s.type)).not.toContain("AMOUNT");

    const withDates = await detectAll(text, { allowedTypes: new Set(["DATE"]) });
    expect(withDates.some((s) => s.text.includes("15.03.2025"))).toBe(true);
  });

  it("lets a deterministic validator win an overlap against NER", async () => {
    const text = "Kontakt a.gunsch@brunner-invent.it steht im Vertrag.";
    // stub claims the e-mail is a person name
    const spans = await detectAll(text, stubNer("a.gunsch@brunner-invent.it"));
    const overlapping = spans.filter((s) => s.text.includes("a.gunsch"));
    expect(overlapping).toHaveLength(1);
    expect(overlapping[0]!.source).toBe("validator");
    expect(overlapping[0]!.type).toBe("EMAIL");
  });
});

describe("identifiers are stable across documents of one project", () => {
  /** Detect in one document and label the findings with the shared mapping. */
  async function label(text: string, mapping: ProjectMapping, ner?: NerRecognizer) {
    const spans = await detectAll(text, ner);
    return new Map(spans.map((span) => [span.text, mapping.labelFor(span.type, span.text)]));
  }

  it("gives the same entity the same identifier in a second document", async () => {
    const mapping = new ProjectMapping();
    const ner = stubNer("Alessandra Gunsch");

    const first = await label(
      "Mandantin Alessandra Gunsch, Kontakt a.gunsch@brunner-invent.it.",
      mapping,
      ner,
    );
    const second = await label(
      "Im Folgeschreiben erscheint Alessandra Gunsch erneut, IBAN IT60X0542811101000000123456.",
      mapping,
      ner,
    );

    expect(first.get("Alessandra Gunsch")).toBe("PERSON-A");
    // The decisive assertion: a NEW document, same person, same identifier.
    expect(second.get("Alessandra Gunsch")).toBe("PERSON-A");
    // Independent entities keep their own sequence per type.
    expect(first.get("a.gunsch@brunner-invent.it")).toBe("EMAIL-A");
    expect(second.get("IT60X0542811101000000123456")).toBe("BANK-ACCOUNT-A");
  });

  it("gives a different person a different identifier", async () => {
    const mapping = new ProjectMapping();
    const a = await label("Hier klagt Alessandra Gunsch.", mapping, stubNer("Alessandra Gunsch"));
    const b = await label("Dort klagt Elena Röggl.", mapping, stubNer("Elena Röggl"));
    expect(a.get("Alessandra Gunsch")).toBe("PERSON-A");
    expect(b.get("Elena Röggl")).toBe("PERSON-B");
  });
});

describe("selection-driven detection (Phase 12)", () => {
  const fake = (spans: Span[]): NerRecognizer => ({ detect: async () => spans });
  const sp = (text: string, type: Span["type"], start: number): Span => ({
    start,
    end: start + text.length,
    text,
    type,
    source: "ner",
    confidence: 0.99,
  });

  it("keeps only the allowed entity types", async () => {
    const text = "Mario Rossi lebt in Bozen.";
    const ner = fake([sp("Mario Rossi", "PERSON", 0), sp("Bozen", "ADDRESS", 20)]);
    const spans = await detectAll(text, {
      recognizers: [ner],
      allowedTypes: new Set(["PERSON"]),
      skipValidators: true,
    });
    expect(spans.map((s) => s.type)).toEqual(["PERSON"]);
  });

  it("unions two recognizers and de-duplicates an overlap", async () => {
    const text = "Mario Rossi";
    const a = fake([sp("Mario Rossi", "PERSON", 0)]);
    const b = fake([sp("Mario Rossi", "PERSON", 0)]);
    const spans = await detectAll(text, { recognizers: [a, b], skipValidators: true });
    expect(spans).toHaveLength(1);
  });

  it("behält ergänzende Treffer und liefert bei Ausfall des zweiten Modells kein Teilergebnis", async () => {
    const text = "Lina Kiesel, Nora Zinntal";
    const first = fake([sp("Lina Kiesel", "PERSON", 0)]);
    const second = fake([sp("Nora Zinntal", "PERSON", 13)]);
    expect((await detectAll(text, { recognizers: [first, second] })).map((s) => s.text))
      .toEqual(["Lina Kiesel", "Nora Zinntal"]);
    const failed = { detect: async (): Promise<Span[]> => { throw new Error("Modell ausgefallen"); } };
    await expect(detectAll(text, { recognizers: [first, failed] })).rejects.toThrow("Modell ausgefallen");
  });

  it("runs validators when not skipped and no model is given", async () => {
    const spans = await detectAll("Schreiben an a.muster@example.it bitte.", {
      allowedTypes: new Set(["EMAIL"]),
    });
    expect(spans.some((s) => s.type === "EMAIL")).toBe(true);
  });
});

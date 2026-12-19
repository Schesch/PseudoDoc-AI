import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, ENTITY_CLASSES, planDetection } from "./routing";
import { resolveModel } from "./models";

describe("Standardmodell unabhängig von der Behandlung", () => {
  it("verlangt immer ein Modell und Regeln; erkennt Datum unabhängig von der Ausgabewahl", () => {
    const plan = planDetection();
    expect(DEFAULT_MODEL).toBe("gliner-2.5");
    expect(plan.models).toEqual(["gliner-2.5"]);
    expect(plan.useValidators).toBe(true);
    expect(plan.supportedTypes.has("DATE")).toBe(true);
    expect(plan.supportedTypes.has("PERSON")).toBe(true);
    expect(plan.supportedTypes.has("ORGANIZATION")).toBe(true);
    expect(plan.supportedTypes.has("CONFIDENTIAL")).toBe(true);
  });

  it("bietet BERT nur als expliziten Einzelvergleich mit seinen tatsächlichen Klassen", () => {
    const plan = planDetection("multilingual-bert");
    expect(plan.models).toEqual(["multilingual-bert"]);
    expect(plan.supportedTypes.has("ORGANIZATION")).toBe(true);
    expect(plan.supportedTypes.has("DATE")).toBe(true); // Regeln bleiben aktiv.
  });

  it("nennt die vollständigen gepinnten Paketbytes statt nur der ONNX-Datei", () => {
    expect(planDetection().downloadBytes).toBe(580314962);
    expect(planDetection("multilingual-bert").downloadBytes).toBe(181416359);
    expect(planDetection(DEFAULT_MODEL, [DEFAULT_MODEL]).downloadBytes).toBe(0);
    expect(resolveModel(DEFAULT_MODEL).revision).toHaveLength(40);
    expect(() => resolveModel("toString")).toThrow("Unknown NER model");
  });

  it("plant beide vollständigen Pakete und lädt nur fehlende Modelle", () => {
    const plan = planDetection("both", ["multilang-pii"]);
    expect(plan.models).toEqual(["multilang-pii", "gliner-2.5"]);
    expect(plan.downloadBytes).toBe(580314962);
    expect(plan.packageBytes).toBe(876082068);
    expect(plan.supportedTypes.has("ORGANIZATION")).toBe(true);
    expect(plan.supportedTypes.has("CONFIDENTIAL")).toBe(true);
    expect(resolveModel("gliner-2.5").runtime).toBe("gliner-boundary");
    expect(planDetection("both", ["gliner-2.5"]).downloadBytes).toBe(295767106);
  });

  it("zählt keine Klasse doppelt und hat alle drei Beschriftungen", () => {
    const types = ENTITY_CLASSES.flatMap((cls) => cls.entityTypes);
    expect(new Set(types).size).toBe(types.length);
    for (const cls of ENTITY_CLASSES) expect(cls.label.de && cls.label.it && cls.label.en).toBeTruthy();
  });
});

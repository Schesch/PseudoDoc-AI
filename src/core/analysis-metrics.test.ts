import { afterEach, expect, it, vi } from "vitest";
import { analysisMetrics, clearAnalysisMetrics } from "./analysis-metrics";

afterEach(() => { vi.unstubAllGlobals(); clearAnalysisMetrics(); });

it("misst nur nach Opt-in, begrenzt Einträge und verwirft Messungen nach Abbruch", () => {
  const controller = new AbortController();
  vi.stubGlobal("location", { search: "" });
  expect(analysisMetrics(controller.signal)).toBeUndefined();
  vi.stubGlobal("location", { search: "?diagnostics=1" });
  const measure = analysisMetrics(controller.signal)!;
  for (let i = 0; i < 100; i++) measure("encoder", 2, 1);
  const entries = performance.getEntriesByName("pseudodoc:encoder") as PerformanceMeasure[];
  expect(entries).toHaveLength(1);
  expect(entries[0]!.duration).toBe(200);
  expect(entries[0]!.detail).toEqual({ count: 100 });
  controller.abort();
  clearAnalysisMetrics();
  measure("encoder", 20);
  expect(performance.getEntriesByName("pseudodoc:encoder")).toHaveLength(0);
});

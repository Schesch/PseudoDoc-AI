/** Opt-in, nur numerische Summen im RAM der aktuellen Seite. Kein Dokumenttext,
 * Dateiname, Tensor, Storage, Logging oder Netzwerk. Für lokale Benchmarks. */
export const METRICS = ["read", "parse", "support", "render", "ocr", "image-check", "tokenize", "encoder", "head", "pii", "validators", "merge", "positions", "first-page", "total"] as const;
export type AnalysisMetric = typeof METRICS[number];
export type Measurement = { ms: number; count: number };
export type Measurements = Partial<Record<AnalysisMetric, Measurement>>;
export type Measure = (name: AnalysisMetric, ms: number, count?: number) => void;

export function clearAnalysisMetrics(): void {
  for (const name of METRICS) performance.clearMeasures(`pseudodoc:${name}`);
}

export function analysisMetrics(signal: AbortSignal): Measure | undefined {
  clearAnalysisMetrics();
  if (new URLSearchParams(location.search).get("diagnostics") !== "1") return;
  const totals: Measurements = {};
  return (name, ms, count = 1) => {
    if (signal.aborted) return;
    const previous = totals[name] ?? { ms: 0, count: 0 };
    const total = { ms: previous.ms + ms, count: previous.count + count };
    totals[name] = total;
    // Höchstens ein Eintrag je fester Kategorie, auch bei sehr langen Dateien.
    performance.clearMeasures(`pseudodoc:${name}`);
    performance.measure(`pseudodoc:${name}`, { start: 0, duration: total.ms, detail: { count: total.count } });
  };
}

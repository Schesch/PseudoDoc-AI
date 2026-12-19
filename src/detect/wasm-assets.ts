import mjs from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

// Ein gemeinsamer klassischer WASM-Pfad, auch für Safari; kein CDN-Fallback.
export const wasmPaths = { mjs, wasm };

/** Zwei Rechenthreads pro aktivem Modell, dazu höchstens ein OCR-Worker.
 * Beide Modelle laufen weiterhin nacheinander; keine zusätzlichen Modellkopien.
 * ORT prüft zusätzlich die tatsächliche WASM-Thread-Fähigkeit und fällt auf 1 zurück. */
export function wasmThreadCount(): 1 | 2 | 4 {
  const cores = globalThis.navigator?.hardwareConcurrency ?? 1;
  if (globalThis.crossOriginIsolated !== true || typeof SharedArrayBuffer !== "function" || cores < 4) return 1;
  // Nur beim Entwickler-Build für reproduzierbare 1/2/4-Vergleiche; kein UI-Schalter.
  const limit = import.meta.env.VITE_WASM_THREADS;
  return limit === "1" ? 1 : limit === "4" && cores >= 8 ? 4 : 2;
}

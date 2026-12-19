import { afterEach, expect, it, vi } from "vitest";
import { wasmThreadCount } from "./wasm-assets";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("begrenzt das CPU-Budget und fällt ohne Isolation/SharedArrayBuffer auf einen Thread zurück", () => {
  vi.stubGlobal("crossOriginIsolated", true);
  for (const cores of [1, 2, 3, 4, 8, 32]) {
    vi.stubGlobal("navigator", { hardwareConcurrency: cores });
    expect(wasmThreadCount()).toBe(cores < 4 ? 1 : 2);
  }
  vi.stubEnv("VITE_WASM_THREADS", "4");
  expect(wasmThreadCount()).toBe(4);
  vi.stubGlobal("navigator", { hardwareConcurrency: 4 });
  expect(wasmThreadCount()).toBe(2);
  vi.stubEnv("VITE_WASM_THREADS", "1");
  expect(wasmThreadCount()).toBe(1);
  vi.stubEnv("VITE_WASM_THREADS", "99");
  expect(wasmThreadCount()).toBe(2);
  vi.stubGlobal("crossOriginIsolated", false);
  expect(wasmThreadCount()).toBe(1);
  vi.stubGlobal("crossOriginIsolated", true);
  vi.stubGlobal("SharedArrayBuffer", undefined);
  expect(wasmThreadCount()).toBe(1);
});

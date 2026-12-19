import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

const mupdfWasm = new URL("../../node_modules/mupdf/dist/mupdf-wasm.wasm", import.meta.url).href;

/** Große Binärdateien werden gepuffert statt im Service-Worker-Installationslauf
 * gestreamt. Das umgeht Cache.put-Netzwerkfehler in persistentem Chromium. */
export const offlineWasmAssets = [
  { url: ortWasm, bytes: 12_942_611, sha256: "f4f290847a4df02d0b93cdbf39b4b0e71acefbe80573e7e6b9342a7abd7b290a" },
  { url: mupdfWasm, bytes: 10_408_550, sha256: "f7d39be2ea7bf8f65ffe1b11f405547d0a5b7e3b94d4c1ef59d16687411bdebf" },
] as const;

import manifest from "../../scripts/browser-models.json";
import { MODEL_CHOICES, planDetection, type ModelChoice, type ModelKey } from "./routing";

export const MODEL_CACHE = "transformers-cache";
const MODEL_CHOICE_CACHE_KEY = "/models/.pseudodoc-choice";
export const modelAssets = (key: ModelKey) => {
  const model = manifest.models.find((m) => m.key === key);
  if (!model) throw new Error("Unbekanntes Modellpaket");
  return model.files
    .filter((f) => !["onnx/model.onnx", "special_tokens_map.json"].includes(f.path))
    .map((file) => ({ ...file, url: `/models/${model.id}/${file.path}` }));
};

export async function matchesAsset(bytes: ArrayBuffer, expected: { bytes: number; sha256: string }): Promise<boolean> {
  if (bytes.byteLength !== expected.bytes) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") === expected.sha256;
}

/** Nur App-Dateien, nie Dokumentdaten. Vor Workerstart im Hauptkontext speichern. */
export async function prepareModelCache(key: ModelKey, signal: AbortSignal, onProgress: (fraction: number) => void): Promise<void> {
  await prepareAssetCache(MODEL_CACHE, modelAssets(key), signal, onProgress);
}

export interface CachedAsset { url: string; bytes: number; sha256: string }

export async function prepareAssetCache(cacheName: string, assets: readonly CachedAsset[], signal: AbortSignal, onProgress: (fraction: number) => void): Promise<void> {
  const cache = await caches.open(cacheName);
  const total = assets.reduce((n, a) => n + a.bytes, 0);
  let complete = 0;
  for (const asset of assets) {
    signal.throwIfAborted();
    const cached = await cache.match(asset.url);
    if (cached) {
      if (!(await matchesAsset(await cached.arrayBuffer(), asset))) {
        await cache.delete(asset.url);
        throw new Error("Modellcache beschädigt. Einrichtung bitte wiederholen.");
      }
    } else {
      // Nur der Einrichtungspfad darf den Cache-only-Service-Worker umgehen.
      const response = await fetch(`${asset.url}?setup=1`, { signal, cache: "no-store" });
      if (!response.ok || !response.body) throw new Error(`Modell-Download fehlgeschlagen (${response.status})`);
      const bytes = new Uint8Array(asset.bytes);
      const reader = response.body.getReader();
      let offset = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (offset + value.byteLength > bytes.length) throw new Error("Modell-Download zu groß");
          bytes.set(value, offset);
          offset += value.byteLength;
          onProgress((complete + offset) / total);
        }
      } finally { await reader.cancel(); }
      signal.throwIfAborted();
      if (offset !== asset.bytes || !(await matchesAsset(bytes.buffer, asset))) {
        throw new Error("Modell-Download unvollständig oder beschädigt");
      }
      await cache.put(asset.url, new Response(bytes, {
        headers: { "content-length": String(asset.bytes), "content-type": asset.url.endsWith(".wasm") ? "application/wasm" : "application/octet-stream" },
      })).catch(() => { throw new Error(`Assetcache nicht beschreibbar: ${asset.url}`); });
    }
    complete += asset.bytes;
    onProgress(complete / total);
  }
  signal.throwIfAborted();
  await verifyAssetCache(cacheName, assets);
}

/** Nach dem Laden, VOR Dokumentfreigabe: keine ungeprüfte Cache-Datei als bereit melden. */
export async function verifyModelCache(key: ModelKey): Promise<void> {
  await verifyAssetCache(MODEL_CACHE, modelAssets(key));
}

/** Kleine App-Einstellung im Modellcache; enthält niemals Dokument- oder Projektdaten. */
export async function rememberModelChoice(choice: ModelChoice): Promise<void> {
  const cache = await caches.open(MODEL_CACHE);
  await cache.put(MODEL_CHOICE_CACHE_KEY, new Response(choice));
}

/** Findet eine vollständige frühere Einrichtung schnell; die Hash-Prüfung folgt in prepareModelCache. */
export async function cachedModelSetup(): Promise<{ choice: ModelChoice; models: ModelKey[] } | null> {
  const cache = await caches.open(MODEL_CACHE);
  const installed = new Map<ModelKey, boolean>(await Promise.all(
    (["multilang-pii", "gliner-2.5"] as const).map(async (key) => [
      key,
      (await Promise.all(modelAssets(key).map((asset) => cache.match(asset.url)))).every(Boolean),
    ] as const),
  ));
  const models = (["multilang-pii", "gliner-2.5"] as const).filter((key) => installed.get(key));
  if (models.length === 0) return null;
  const remembered = await cache.match(MODEL_CHOICE_CACHE_KEY).then((response) => response?.text());
  if (MODEL_CHOICES.includes(remembered as ModelChoice)
      && planDetection(remembered as ModelChoice).models.every((key) => installed.get(key))) {
    return { choice: remembered as ModelChoice, models };
  }
  if (installed.get("multilang-pii") && installed.get("gliner-2.5")) return { choice: "both", models };
  return { choice: models[0] as ModelChoice, models };
}

async function verifyAssetCache(cacheName: string, assets: readonly CachedAsset[]): Promise<void> {
  const cache = await caches.open(cacheName);
  for (const asset of assets) {
    const response = await cache.match(asset.url);
    if (!response) {
      throw new Error(`Modellcache-Datei fehlt: ${asset.url}`);
    }
    const bytes = await response.arrayBuffer();
    if (!(await matchesAsset(bytes, asset))) {
      await cache.delete(asset.url);
      throw new Error(`Modellcache-Prüfsumme falsch: ${asset.url} (${bytes.byteLength} Bytes, erwartet ${asset.bytes})`);
    }
  }
}

/** Nur dieses Modell entfernen, damit Wiederholen keine defekten Bytes wiederverwendet. */
export async function clearModelCache(key: ModelKey): Promise<void> {
  const cache = await caches.open(MODEL_CACHE);
  for (const asset of modelAssets(key)) await cache.delete(asset.url);
}

import { afterEach, expect, it, vi } from "vitest";
import { cachedModelSetup, clearModelCache, matchesAsset, modelAssets, prepareModelCache, rememberModelChoice, verifyModelCache } from "./model-assets";

afterEach(() => vi.unstubAllGlobals());

it("prüft Größe und Inhalt statt einem erfolgreichen Download allein zu vertrauen", async () => {
  const bytes = new TextEncoder().encode("abc").buffer;
  const expected = { bytes: 3, sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" };
  expect(await matchesAsset(bytes, expected)).toBe(true);
  expect(await matchesAsset(new TextEncoder().encode("abd").buffer, expected)).toBe(false);
  expect(await matchesAsset(new TextEncoder().encode("ab").buffer, expected)).toBe(false);
  for (const key of ["multilingual-bert", "multilang-pii"] as const) {
    const files = modelAssets(key);
    expect(files).toHaveLength(4);
    expect(files.every((f) => f.url.startsWith("/models/") && f.sha256.length === 64)).toBe(true);
    expect(files.some((f) => f.path === "onnx/model.onnx")).toBe(false);
  }
});

it("startet bei Abbruch oder defektem vorhandenen Cache keinen Netzwerk-Fallback", async () => {
  const cache = { match: vi.fn(), delete: vi.fn().mockResolvedValue(true) };
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue(cache) });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  controller.abort();
  await expect(prepareModelCache("multilang-pii", controller.signal, () => {})).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  cache.match.mockResolvedValue(new Response("defekt"));
  await expect(prepareModelCache("multilang-pii", new AbortController().signal, () => {})).rejects.toThrow("beschädigt");
  expect(fetch).not.toHaveBeenCalled();
  expect(cache.delete).toHaveBeenCalledOnce();
});

it("verweigert fehlende oder beschädigte Cache-Dateien und löscht nur die Modellziele", async () => {
  const cache = { match: vi.fn(), delete: vi.fn().mockResolvedValue(true) };
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue(cache) });
  await expect(verifyModelCache("multilang-pii")).rejects.toThrow("Datei fehlt");
  cache.match.mockResolvedValue(new Response("defekt"));
  await expect(verifyModelCache("multilang-pii")).rejects.toThrow("Prüfsumme falsch");
  expect(cache.delete).toHaveBeenCalledWith(modelAssets("multilang-pii")[0]!.url);
  cache.delete.mockClear();
  await clearModelCache("multilang-pii");
  expect(cache.delete.mock.calls.map(([url]) => url)).toEqual(modelAssets("multilang-pii").map((f) => f.url));
  cache.match.mockRejectedValue(new DOMException("Speicherzugriff verweigert", "QuotaExceededError"));
  await expect(verifyModelCache("multilang-pii")).rejects.toThrow("Speicherzugriff verweigert");
});

it("stellt die Modellwahl aus vollständigen lokalen Paketen wieder her", async () => {
  const entries = new Map<string, Response>();
  const cache = {
    match: vi.fn((url: string) => Promise.resolve(entries.get(url))),
    put: vi.fn((url: string, response: Response) => { entries.set(url, response); }),
  };
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue(cache) });
  for (const asset of modelAssets("gliner-2.5")) entries.set(asset.url, new Response());
  expect(await cachedModelSetup()).toEqual({ choice: "gliner-2.5", models: ["gliner-2.5"] });
  for (const asset of modelAssets("multilang-pii")) entries.set(asset.url, new Response());
  expect(await cachedModelSetup()).toEqual({ choice: "both", models: ["multilang-pii", "gliner-2.5"] });
  await rememberModelChoice("gliner-2.5");
  expect(await cachedModelSetup()).toEqual({ choice: "gliner-2.5", models: ["multilang-pii", "gliner-2.5"] });
});

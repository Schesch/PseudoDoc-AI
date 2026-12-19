import { afterEach, describe, expect, it, vi } from "vitest";
import { createNerClient, NerFailure } from "./ner-client";

class WorkerStub {
  static latest: WorkerStub;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { WorkerStub.latest = this; }
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("NER-Worker-Lebenszyklus", () => {
  it("überträgt nur angeforderte numerische Messungen und weist ungültige Werte zurück", async () => {
    vi.stubGlobal("Worker", WorkerStub);
    const client = createNerClient("multilang-pii");
    const worker = WorkerStub.latest;
    worker.onmessage?.({ data: { id: 1, kind: "init", ok: true } } as MessageEvent);
    await client.ready;
    const measure = vi.fn();
    const task = client.detect("Erfundener Text", { measure });
    await Promise.resolve();
    expect(worker.postMessage).toHaveBeenLastCalledWith({ id: 2, kind: "detect", text: "Erfundener Text", diagnostics: true });
    worker.onmessage?.({ data: { id: 2, kind: "detect", ok: true, spans: [], measurements: { encoder: { ms: 10, count: 1 } } } } as MessageEvent);
    await task;
    expect(measure).toHaveBeenCalledWith("encoder", 10, 1);
    const invalid = client.detect("Erfundener Text", { measure });
    const rejected = expect(invalid).rejects.toThrow("Laufzeitmessung");
    await Promise.resolve();
    worker.onmessage?.({ data: { id: 3, kind: "detect", ok: true, spans: [], measurements: { encoder: null } } } as MessageEvent);
    await rejected;
    expect(client.available).toBe(false);
  });
  it("beendet aktive Inferenz bei Abbruch und verwirft späten Fortschritt", async () => {
    vi.stubGlobal("Worker", WorkerStub);
    const client = createNerClient("multilang-pii");
    const worker = WorkerStub.latest;
    worker.onmessage?.({ data: { id: 1, kind: "init", ok: true } } as MessageEvent);
    await client.ready;
    const controller = new AbortController();
    const progress = vi.fn();
    const task = client.detect("Erfundene Testperson", { signal: controller.signal, onProgress: progress });
    const rejected = expect(task).rejects.toMatchObject({ name: "AbortError" });
    await Promise.resolve();
    worker.onmessage?.({ data: { id: 2, kind: "inferenceProgress", completed: 1, total: 2 } } as MessageEvent);
    expect(progress).toHaveBeenCalledWith(1, 2);
    controller.abort();
    await rejected;
    expect(client.available).toBe(false);
    expect(worker.terminate).toHaveBeenCalledOnce();
    worker.onmessage?.({ data: { id: 2, kind: "inferenceProgress", completed: 2, total: 2 } } as MessageEvent);
    expect(progress).toHaveBeenCalledTimes(1);
  });

  it("beendet einen hängenden Worker nach der begrenzten Antwortfrist", async () => {
    vi.useFakeTimers(); vi.stubGlobal("Worker", WorkerStub);
    const client = createNerClient("multilang-pii");
    WorkerStub.latest.onmessage?.({ data: { id: 1, kind: "init", ok: true } } as MessageEvent);
    await client.ready;
    const task = client.detect("Erfundene Testperson");
    const rejected = expect(task).rejects.toThrow("antwortet nicht");
    await vi.advanceTimersByTimeAsync(60_000);
    await rejected;
    expect(client.available).toBe(false);
  });
  it("gibt die Initialisierung nicht durch fremde oder vertauschte Nachrichten frei", async () => {
    vi.stubGlobal("Worker", WorkerStub);
    const client = createNerClient("test");
    let ready = false;
    const rejected = expect(client.ready).rejects.toThrow("Unerwartete");
    void client.ready.then(() => { ready = true; }, () => {});
    WorkerStub.latest.onmessage?.({ data: { id: 1, kind: "ready" } } as MessageEvent);
    await Promise.resolve();
    expect(ready).toBe(false);
    WorkerStub.latest.onmessage?.({ data: { id: 1, kind: "detect", spans: [], ok: true } } as MessageEvent);
    await rejected;
    expect(WorkerStub.latest.terminate).toHaveBeenCalledOnce();
  });
  it("beendet auch noch offene Initialisierung und lässt keine Promise hängen", async () => {
    vi.stubGlobal("Worker", WorkerStub);
    const client = createNerClient("test");
    const rejected = expect(client.ready).rejects.toThrow("beendet");
    client.terminate();
    await rejected;
    expect(WorkerStub.latest.terminate).toHaveBeenCalledOnce();
  });

  it("verwirft ausstehende Erkennung bei Worker-Fehlern", async () => {
    vi.stubGlobal("Worker", WorkerStub);
    const client = createNerClient("test");
    WorkerStub.latest.onmessage?.({ data: { id: 1, kind: "init", ok: true } } as MessageEvent);
    await client.ready;
    const detection = client.detect("Erfundene Testperson");
    await Promise.resolve();
    const rejected = expect(detection).rejects.toThrow("fehlgeschlagen");
    WorkerStub.latest.onerror?.();
    await rejected;
    await expect(client.detect("spätere Anfrage")).rejects.toThrow("beendet");
    await expect(client.detect("spätere Anfrage")).rejects.toBeInstanceOf(NerFailure);
  });
});

import { afterEach, expect, it, vi } from "vitest";
import { prepareAssetCache } from "../detect/model-assets";
import { prepareOfflineApp } from "./offline-setup";

vi.mock("../detect/model-assets", () => ({ prepareAssetCache: vi.fn().mockResolvedValue(undefined) }));

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

it("gibt die Produktion erst mit aktiv kontrollierendem App-Cache frei", async () => {
  vi.stubEnv("DEV", false);
  const events = new EventTarget();
  const serviceWorker = {
    getRegistration: vi.fn().mockResolvedValue(undefined), register: vi.fn().mockResolvedValue({}), ready: Promise.resolve({}),
    controller: null as (EventTarget & { state: string }) | null,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: vi.fn(events.removeEventListener.bind(events)),
  };
  vi.stubGlobal("navigator", { serviceWorker });
  let ready = false;
  const setup = prepareOfflineApp().then(() => { ready = true; });
  await Promise.resolve(); await Promise.resolve();
  expect(ready).toBe(false);
  serviceWorker.controller = Object.assign(new EventTarget(), { state: "activating" });
  events.dispatchEvent(new Event("controllerchange"));
  await Promise.resolve();
  expect(ready).toBe(false);
  serviceWorker.controller.state = "activated";
  serviceWorker.controller.dispatchEvent(new Event("statechange"));
  await setup;
  expect(ready).toBe(true);
  expect(serviceWorker.register).toHaveBeenCalledWith("/app/sw.js", { scope: "/app/", updateViaCache: "none" });
  expect(prepareAssetCache).toHaveBeenCalledOnce();
  expect(serviceWorker.removeEventListener).toHaveBeenCalled();
});

it("lässt fehlgeschlagene oder hängende Offline-Einrichtung nicht als bereit passieren", async () => {
  vi.stubEnv("DEV", false);
  vi.stubGlobal("navigator", {});
  await expect(prepareOfflineApp()).rejects.toThrow("nicht verfügbar");
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockResolvedValue(undefined), register: vi.fn().mockRejectedValue(new Error("quota")) } });
  await expect(prepareOfflineApp()).rejects.toThrow("quota");
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockResolvedValue(undefined), register: vi.fn().mockResolvedValue({}), ready: new Promise(() => {}) } });
  const assertion = expect(prepareOfflineApp()).rejects.toThrow("nicht abgeschlossen");
  await vi.advanceTimersByTimeAsync(30_001);
  await assertion;
});

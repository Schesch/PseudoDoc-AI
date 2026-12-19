import { prepareAssetCache } from "../detect/model-assets";
import { offlineWasmAssets } from "./offline-wasm-assets";

export const WASM_CACHE = "pseudodoc-wasm-v1";

/** Der App-Cache muss fertig sein, bevor eine Dokumentdatei geöffnet werden darf. */
export async function prepareOfflineApp(): Promise<void> {
  // Der Vite-Entwicklungsserver hat keinen Produktions-Service-Worker.
  if (import.meta.env.DEV) return;
  if (!("serviceWorker" in navigator)) throw new Error("Offline-Cache nicht verfügbar");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onChange: (() => void) | undefined;
  let controller: ServiceWorker | null = null;
  let observedTarget: ServiceWorker | null = null;
  const stopObservingController = () => {
    if (onChange) controller?.removeEventListener("statechange", onChange);
  };
  let cancelled = false;
  const abort = new AbortController();
  try {
    await Promise.race([
      (async () => {
        const cachedRegistration = await navigator.serviceWorker.getRegistration("/app/");
        const registration = !navigator.onLine && cachedRegistration?.active
          ? cachedRegistration
          : await navigator.serviceWorker.register("/app/sw.js", { scope: "/app/", updateViaCache: "none" }).catch(error => {
              // Auch bei ausgefallenem Server kann navigator.onLine noch wahr sein.
              if (cachedRegistration?.active && navigator.serviceWorker.controller?.state === "activated") return cachedRegistration;
              throw error;
            });
        await navigator.serviceWorker.ready;
        if (cancelled) return;
        const target = registration.installing ?? registration.waiting ?? registration.active;
        await new Promise<void>((resolve, reject) => {
          onChange = () => {
            if (controller !== navigator.serviceWorker.controller) {
              controller?.removeEventListener("statechange", onChange!);
              controller = navigator.serviceWorker.controller;
              controller?.addEventListener("statechange", onChange!);
            }
            if (controller && target?.state === "installed" && registration.waiting === target && controller !== target) {
              const error = new Error("Appupdate wartet auf geschlossene Editor-Tabs"); error.name = "AppUpdatePending"; reject(error); return;
            }
            // controllerchange kann bereits im Zustand „activating“ eintreffen.
            if (controller?.state === "activated" && (!target || controller === target)) resolve();
          };
          observedTarget = target;
          observedTarget?.addEventListener("statechange", onChange);
          navigator.serviceWorker.addEventListener("controllerchange", onChange);
          onChange();
        });
        await prepareAssetCache(WASM_CACHE, offlineWasmAssets, abort.signal, () => undefined);
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort.abort();
          reject(new Error("Offline-Einrichtung nicht abgeschlossen"));
        }, 30_000);
      }),
    ]);
  } finally {
    cancelled = true;
    abort.abort();
    clearTimeout(timer);
    if (onChange) navigator.serviceWorker.removeEventListener("controllerchange", onChange);
    stopObservingController();
    if (onChange) (observedTarget as ServiceWorker | null)?.removeEventListener("statechange", onChange);
  }
}

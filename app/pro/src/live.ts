import { desktop } from './desktop';
import { category } from './recognition';
import type { Doc, Finding, Model } from './types';
type Prediction = { start: number; end: number; text: string; type: string };
interface Reply {
  model: { predictions: Prediction[] };
}
const workers = new Map<Model, Worker>();
let ready = false,
  pending: Promise<void> | null = null;
/** Erst nach erfolgreicher Initialisierung aller benötigten Modelle bereit (M1). */
export const liveReady = () => ready && workers.size === (desktop ? 1 : 2);
/** Läuft gerade eine Vorbereitung? Währenddessen werden keine Dateien angenommen. */
export const preparingModels = () => pending !== null;
export const disposeModels = () => {
  ready = false;
  for (const w of workers.values()) w.terminate();
  workers.clear();
};
let accepting = false;
let sequence = 0;
export const acceptPrivate = () => {
  accepting = true;
};
export const canPrepare = () =>
  !accepting && (desktop ? location.origin === 'https://pseudodoc.invalid' && !!window.pseudodoc
    : location.protocol === 'http:' && location.hostname === '127.0.0.1');
function message(worker: Worker, kind: string, value: unknown): Promise<Reply> {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('model-timeout')), 90000);
    worker.onmessage = ({ data }) => {
      if (data.id !== id) return;
      clearTimeout(timer);
      data.error ? reject(Error('model')) : resolve(data.result);
    };
    worker.onerror = () => {
      clearTimeout(timer);
      reject(Error('model'));
    };
    worker.postMessage({ id, kind, value });
  });
}
export function prepareModels() {
  // M1: eine laufende Vorbereitung wird geteilt statt neu gestartet.
  if (desktop && liveReady()) return Promise.resolve();
  pending ??= start().finally(() => {
    pending = null;
  });
  return pending;
}
async function start() {
  if (!canPrepare()) throw Error('model-start');
  disposeModels();
  try {
    for (const m of (desktop ? ['gliner'] : ['gliner', 'bards']) as Model[]) {
      const w = new Worker('/worker.mjs', { type: 'module' });
      workers.set(m, w);
      await new Promise<void>((ok, fail) => {
        const timer = setTimeout(() => fail(Error('worker-timeout')), 20000);
        w.onmessage = ({ data }) => {
          if (data.boot) {
            clearTimeout(timer);
            ok();
          }
        };
        w.onerror = () => {
          clearTimeout(timer);
          fail(Error('worker'));
        };
      });
      await message(w, 'init', m);
    }
    if (desktop && !(await window.pseudodoc?.seal())) throw Error('isolation');
    ready = true;
  } catch (error) {
    disposeModels();
    throw error;
  }
}
export async function analyze(doc: Doc, selected: readonly Model[]) {
  const results: Partial<Record<Model, Finding[][]>> = { ...doc.modelResults };
  if (!liveReady() && desktop) throw Error('model');
  if (!liveReady()) return results;
  try {
    for (const [m, w] of workers) {
      if (!selected.includes(m) || results[m]) continue;
      const pages: Finding[][] = [];
      for (const page of doc.pages) {
        const text = page.lines.join('\n');
        if (!text.trim()) {
          pages.push([]);
          continue;
        }
        const result = await message(w, 'detect', { text, entities: [] });
        pages.push(
          result.model.predictions.map((s) => {
            if (
              !Number.isInteger(s.start) ||
              !Number.isInteger(s.end) ||
              s.start < 0 ||
              s.end <= s.start ||
              s.end > text.length ||
              text.slice(s.start, s.end) !== s.text
            )
              throw Error('model-offset');
            return { ...s, category: category(s.type), sources: [m] };
          }),
        );
      }
      results[m] = pages;
    }
  } catch (error) {
    disposeModels();
    throw error;
  }
  return results;
}

import { createGlinerRecognizer } from '../../src/detect/gliner';
import { detectWithNer } from '../../src/detect/pipeline';
import { mergeSpans } from '../../src/core/merge';
import type { NerRecognizer } from '../../src/detect/ner';

let ner: NerRecognizer | undefined;
self.onmessage = async ({ data }) => {
  const { id, kind, value } = data;
  try {
    if (kind === 'init' && value === 'gliner' && !ner) {
      const start = performance.now();
      ner = await createGlinerRecognizer(async (file) => {
        const reply = await fetch('/models/gliner/' + file);
        if (!reply.ok) throw Error();
        return new Uint8Array(await reply.arrayBuffer());
      });
      await ner.detect('This is a synthetic document without personal information.');
      self.postMessage({ id, result: { loadAndWarmupMs: performance.now() - start } });
    } else if (kind === 'detect' && ner && typeof value.text === 'string' && value.text.length <= 60000) {
      const predictions = mergeSpans(await detectWithNer(value.text, ner)).filter(
        (s) => s.type !== 'CONFIDENTIAL' && s.type !== 'CASE-ID',
      );
      self.postMessage({ id, result: { model: { predictions } } });
    } else throw Error();
  } catch {
    self.postMessage({ id, error: 'model' });
  }
};

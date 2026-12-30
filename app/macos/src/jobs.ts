import type { Translate } from '../../pro/src/types';
import {
  folder,
  processBatch,
  reason,
  textFor,
  type Data,
  type Entry,
  type Folder,
  type Failure,
} from './core';
import { produce } from './output';
import { call, type NativeJob, type Summary } from './shared';

export const phaseName = (phase: string, t: Translate) =>
  ({
    analyze: t('Analysieren', 'Analisi', 'Analysing'),
    assign: t('Zuordnen', 'Associazione', 'Assigning'),
    produce: t('Erzeugen und prüfen', 'Creazione e verifica', 'Generating and checking'),
    save: t('Speichern', 'Salvataggio', 'Saving'),
  })[phase] ?? t('Vorbereiten', 'Preparazione', 'Preparing');
type Handler = {
  status: (label: string) => void;
  preview: (d: Entry, b: Uint8Array) => Promise<boolean>;
  keep: (p: Folder, edit: boolean) => void;
};
export async function runJob(job: NativeJob, snapshot: Data, t: Translate, handler: Handler) {
  const { id, action, inputs } = job;
  const o = snapshot.preferences;
  const report = async (phase: string, index: number) => {
    const label = phaseName(phase, t) + ' · ' + Math.min(index + 1, inputs.length) + ' / ' + inputs.length;
    handler.status(label);
    if (!(await call('progress', { id, label }))) throw Error('cancel');
  };
  const errors: Failure[] = [],
    texts: string[] = [];
  let count = 0;
  try {
    if (job.error) throw Error(job.error);
    const edit = action === 'edit',
      single = edit && inputs.length === 1;
    const p = folder(
      single ? inputs[0]!.name : 'Finder · ' + new Date().toLocaleString(o.locale),
      o.locale,
      single,
    );
    const base = edit || o.linked ? o.main : o.fast;
    const scheme =
      action === 'custom' || action === 'alias' || action === 'redact' ? { ...base, profile: action } : base;
    if (!edit && o.source) {
      const source = snapshot.projects.find((x) => x.id === o.source && !x.single);
      if (!source) throw Error('missing');
      p.terms = source.terms;
    }
    const batch = await processBatch(inputs, p, edit || o.global ? snapshot.office : [], scheme, report);
    errors.push(...batch.errors);
    await report('assign', batch.docs.length);
    if (edit) {
      p.docs = batch.docs;
      count = p.docs.length;
    } else {
      const prepared = new Map<Entry, Uint8Array>();
      for (const [i, d] of batch.docs.entries()) {
        await report('produce', i);
        try {
          if (action !== 'text') {
            const bytes = await produce(d, o.imageFallback);
            await report('produce', i);
            if (o.preview && !(await handler.preview(d, bytes))) {
              await call('cancel', { id });
              throw Error('cancel');
            }
            prepared.set(d, bytes);
          } else textFor(d, t);
        } catch (e) {
          if (reason(e) === 'cancel') throw e;
          errors.push({ name: d.name, error: reason(e) });
          continue;
        }
        if (!o.preview || action === 'text') await publish(i, d);
      }
      if (o.preview && action !== 'text')
        for (const [i, d] of batch.docs.entries()) if (prepared.has(d)) await publish(i, d);
      async function publish(i: number, d: Entry) {
        await report('save', i);
        try {
          const text = action === 'text' || o.auto === 'text' ? textFor(d, t) : '';
          if (action !== 'text') await call('write', { id, index: batch.indices[i], bytes: prepared.get(d) });
          prepared.delete(d);
          if (text)
            texts.push(
              t('Dokument', 'Documento', 'Document') +
                ' ' +
                String(count + 1).padStart(2, '0') +
                '\n\n' +
                text,
            );
          count++;
          p.docs.push(action === 'text' ? d : { ...d, exported: d.revision });
        } catch (e) {
          errors.push({ name: d.name, error: reason(e) });
        }
      }
    }
    if ((edit || o.history) && count) {
      await report('save', count);
      handler.keep(p, edit);
    }
  } catch (e) {
    if (reason(e) !== 'cancel') errors.push({ name: 'Finder', error: reason(e) });
  }
  const summary = await call<Summary>('finish', { id, count, text: texts.join('\n\n') });
  return { ...summary, total: job.total ?? inputs.length, errors };
}

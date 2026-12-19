import { describe, it, expect } from 'vitest';
import { initialState, type Hit, type State } from './state';
import { newTextKey, checkedTextBytes, prepareText, textWithMasks } from './prepare-text';

const text = 'Nora und Nora';
function hit(start: number, value = 'Nora'): Hit {
  return {
    id: String(start),
    label: 'PERSON:' + value,
    accepted: true,
    reviewed: true,
    page: 0,
    span: { type: 'PERSON', source: 'manual', start, end: start + value.length, confidence: 1, text: value },
  };
}
const state: State = {
  ...initialState,
  status: 'ready',
  nerStatus: 'ready',
  kind: 'docx',
  hits: [hit(0), hit(9)],
  pageCount: 1,
  pageSupport: [{ page: 0, searchable: true, characters: text.length, imageCoverage: 0, analysable: true }],
};
describe('Text für KI', () => {
  it('verwendet wiederkehrende Platzhalter, ohne Trefferkennungen oder Zuordnungen zu kopieren', () => {
    const preview = prepareText(state, () => text, null, 'de')!;
    expect(preview.text).toBe('[Person 1] und [Person 1]');
    expect(preview.mapping.get('[Person 1]')).toBe('Nora');
    expect(textWithMasks(preview, new Set(['[Person 1]']), false)).toBe('████ und ████');
    expect(new TextDecoder().decode(checkedTextBytes(preview.text))).toBe(preview.text);
  });
  it('respektiert freigegebene Einzelvorkommen und vorhandene Platzhalter auf anderen Seiten', () => {
    const two: State = {
      ...state,
      pageCount: 2,
      pageSupport: [...state.pageSupport, { ...state.pageSupport[0]!, page: 1 }],
      hits: [hit(0), { ...hit(9), accepted: false }],
    };
    const preview = prepareText(two, (page) => (page ? '[Person 1]' : text), null, 'de')!;
    expect(preview.text).toBe('[Person 2] und Nora\n\n[Person 1]');
    expect(textWithMasks(preview, new Set(), true)).toBe('████ und Nora\n\n[Person 1]');
  });
  it('entfernt die Vereinigung überlappender Angaben', () => {
    const preview = prepareText(
      { ...state, hits: [hit(0), hit(2, 'ra und No'), hit(9)] },
      () => text,
      null,
      'it',
    )!;
    expect(preview.text).toBe('████');
    expect(preview.mapping.size).toBe(0);
  });
  it('entfernt auch von einer PDF-Fläche geschnittene Wörter oder sperrt bei unklarer Geometrie', () => {
    const box = { x0: 11, x1: 15, y0: 1, y1: 5 };
    const doc: State = { ...state, kind: 'pdf', boxes: [{ page: 0, box }] };
    const pdf = {
      spanBoxes: (_: number, start: number) => [{ x0: start * 2, x1: start * 2 + 5, y0: 0, y1: 6 }],
    };
    expect(prepareText(doc, () => text, pdf, 'de')?.text).toBe('[Person 1] ████ [Person 1]');
    expect(prepareText(doc, () => text, { spanBoxes: () => [] }, 'de')).toBeNull();
  });
  it('sperrt bei unvollständiger Analyse, ungültigen Offsets oder nicht verlustfreiem UTF-8', () => {
    expect(prepareText({ ...state, nerStatus: 'off' }, () => text, null, 'de')).toBeNull();
    expect(prepareText(state, () => text.slice(1), null, 'de')).toBeNull();
    expect(prepareText({ ...state, hits: [] }, () => text, null, 'de')).toBeNull();
    expect(() => checkedTextBytes('\ud800')).toThrow();
  });
});

it('schützt bei OCR auch den unmarkierten Teil eines angeschnittenen Wortes und sperrt bei Geometrielücken', () => {
  const text = 'Nora-Testini',
    box = { x0: 1, x1: 50, y0: 1, y1: 10 };
  const page = {
    ...state.pageSupport[0]!,
    characters: text.length,
    raster: true,
    visibleWords: [{ start: 0, end: text.length, box }],
  };
  const doc: State = { ...state, kind: 'pdf', hits: [hit(0)], pageSupport: [page] };
  const pdf = { spanBoxes: () => [box] };
  expect(prepareText(doc, () => text, pdf, 'de')?.text).toBe('████');
  expect(
    prepareText({ ...doc, pageSupport: [{ ...page, visibleWords: [] }] }, () => text, pdf, 'de'),
  ).toBeNull();
});
it('vergibt bei geänderter Auswahl keine Nummer an eine andere Person', () => {
  const text = () => 'Nora und Emil',
    keyring = newTextKey();
  const both = { ...state, hits: [hit(0), hit(9, 'Emil')] };
  expect(prepareText(both, text, null, 'de', keyring)?.text).toBe('[Person 1] und [Person 2]');
  const next = prepareText({ ...both, hits: [hit(9, 'Emil')] }, text, null, 'de', keyring)!;
  expect(next.text).toBe('Nora und [Person 2]');
  expect([...next.mapping]).toEqual([['[Person 2]', 'Emil']]);
});

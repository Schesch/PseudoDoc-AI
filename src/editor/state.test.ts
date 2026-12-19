import { describe, expect, it } from "vitest";
import {
  acceptedHits,
  canExport,
  canRedo,
  canUndo,
  exportBlockers,
  initialState,
  hasUnexportedWork,
  mayDeliver,
  isUncertain,
  reducer,
  uncertainCount,
  unreviewedCount,
  unseenPageNumbers,
  type Hit,
  type State,
} from "./state";
import type { Span } from "../core/types";

const span = (text: string, over: Partial<Span> = {}): Span => ({
  start: 0,
  end: text.length,
  text,
  type: "PERSON",
  source: "ner",
  confidence: 0.9,
  ...over,
});

const hit = (id: string, over: Partial<Hit> = {}): Hit => ({
  id,
  page: 0,
  span: span("Alessandra Gunsch"),
  label: "PERSON-A",
  accepted: true,
  reviewed: false,
  ...over,
});

const withHits = (hits: Hit[]): State => ({ ...initialState, status: "ready", hits });

describe("review reducer", () => {
  it("warnt beim Verwerfen und entwertet alte Exportberichte nach Korrekturen", () => {
    const ready: State = { ...withHits([hit("a")]), fileName: "synthetisch.pdf" };
    expect(hasUnexportedWork(ready)).toBe(true);
    expect(hasUnexportedWork(initialState)).toBe(false);
    const exported: State = { ...ready, report: {
      fileName: "ausgabe.pdf", redactionCount: 1, appliedHits: 1, leftovers: [], delivered: true,
      unsupportedPages: [], mode: "anonymize", notes: [], reviewLevel: "secure",
    } };
    expect(hasUnexportedWork(exported)).toBe(false);
    const changed = reducer(exported, { type: "toggle", id: "a" });
    expect(changed.report).toBeNull();
    expect(hasUnexportedWork(changed)).toBe(true);
    const reopened = reducer({ ...changed, seenPages: [0, 1] }, {
      type: "analysing", fileName: "synthetisch.pdf", kind: "pdf",
    });
    expect(reopened).toMatchObject({ hits: [], boxes: [], past: [], future: [],
      selectedHitId: null, report: null, seenPages: [], warnings: [] });
  });
  it("toggling a hit also marks it reviewed", () => {
    const state = reducer(withHits([hit("a")]), { type: "toggle", id: "a" });
    expect(state.hits[0]!.accepted).toBe(false);
    expect(state.hits[0]!.reviewed).toBe(true);
  });

  it("a rejected hit is excluded from the export set", () => {
    const state = reducer(withHits([hit("a"), hit("b")]), { type: "toggle", id: "a" });
    expect(acceptedHits(state).map((h) => h.id)).toEqual(["b"]);
  });

  it("document scope applies the decision to every identical occurrence", () => {
    const state = withHits([
      hit("a", { span: span("Alessandra Gunsch") }),
      hit("b", { span: span("Alessandra Gunsch"), page: 1 }),
      hit("c", { span: span("Elena Röggl"), label: "PERSON-B" }),
    ]);
    const next = reducer(state, { type: "toggle", id: "a", scope: "document" });
    expect(next.hits.map((h) => h.accepted)).toEqual([false, false, true]);
  });

  it("fasst nur gleich geschriebenen normalisierten Text zusammen, nicht semantisch ähnliche Datumsvarianten", () => {
    const state = withHits([
      hit("a", { span: span("28.08.2026", { type: "DATE" }), label: "DATE-A" }),
      hit("b", { span: span("August 28, 2026", { type: "DATE" }), label: "DATE-A", page: 1 }),
      hit("c", { span: span("28.08.2026", { type: "DOCUMENT-ID" }), label: "DOCUMENT-ID-A" }),
    ]);
    const once = reducer(state, { type: "toggle", id: "a", scope: "one" });
    expect(once.hits.map((h) => h.accepted)).toEqual([false, true, true]);
    const all = reducer(state, { type: "toggle", id: "a", scope: "document" });
    expect(all.hits.map((h) => h.accepted)).toEqual([false, true, true]);
    expect(all.hits.map((h) => h.reviewed)).toEqual([true, false, false]);
  });

  it("counts unreviewed hits — the basis of the honest export status", () => {
    const state = withHits([hit("a"), hit("b", { reviewed: true })]);
    expect(unreviewedCount(state)).toBe(1);
    expect(state.hits[0]!.reviewed).toBe(false);
  });

  it("bestätigt erhaltene Datumsangaben, ohne sie heimlich zur Entfernung umzuschalten", () => {
    const state = withHits([
      hit("a", { span: span("28.08.2026", { type: "DATE" }), accepted: false }),
      hit("b", { span: span("August 28, 2026", { type: "DATE" }), accepted: false }),
      hit("c"),
    ]);
    expect(unreviewedCount(state)).toBe(3);
    const treated = reducer(state, { type: "decideTypes", types: ["DATE"], accepted: true });
    expect(treated.hits.map((hit) => hit.accepted)).toEqual([true, true, true]);
    expect(treated.hits.map((hit) => hit.reviewed)).toEqual([true, true, false]);
    expect(reducer(treated, { type: "undo" }).hits).toEqual(state.hits);
  });

  it("loading a new file clears hits and report but keeps the model status", () => {
    const dirty: State = {
      ...withHits([hit("a")]),
      report: {
        fileName: "x.pdf",
        redactionCount: 1,
        appliedHits: 1,
        leftovers: [],
        delivered: true,
        unsupportedPages: [],
        mode: "anonymize",
        notes: [],
        reviewLevel: "secure",
      },
      nerStatus: "ready",
    };
    const state = reducer(dirty, { type: "analysing", fileName: "neu.docx", kind: "docx" });
    expect(state.hits).toEqual([]);
    expect(state.report).toBeNull();
    expect(state.nerStatus).toBe("ready");
    expect(state.kind).toBe("docx");
  });

  it("behält nach einer Entscheidung den gewählten Ort", () => {
    const state = { ...withHits([
      hit("a"),
      hit("b", { page: 1 }),
      hit("c", { page: 2, reviewed: true }),
    ]), selectedHitId: "a", pageCount: 3 };
    const next = reducer(state, { type: "decide", id: "a", accepted: true, scope: "one" });
    expect(next).toMatchObject({ selectedHitId: "a", currentPage: 0 });
  });

  it("behält nach einem Schnell-Export den Hinweis auf ungesicherte Arbeit", () => {
    const ready: State = { ...withHits([hit("a")]), fileName: "synthetisch.pdf" };
    const quick: State = { ...ready, report: {
      fileName: "arbeitskopie.pdf", redactionCount: 1, appliedHits: 1, leftovers: [], delivered: true,
      unsupportedPages: [], mode: "redact", notes: [], reviewLevel: "quick",
    } };
    expect(hasUnexportedWork(quick)).toBe(true);
  });
});

describe("undo / redo", () => {
  it("undoes and redoes a chain of decisions in order", () => {
    let state = withHits([hit("a"), hit("b"), hit("c")]);
    state = reducer(state, { type: "toggle", id: "a" });
    state = reducer(state, { type: "toggle", id: "b" });
    state = reducer(state, { type: "toggle", id: "c" });
    expect(acceptedHits(state)).toHaveLength(0);

    state = reducer(state, { type: "undo" });
    expect(acceptedHits(state).map((h) => h.id)).toEqual(["c"]);
    state = reducer(state, { type: "undo" });
    expect(acceptedHits(state).map((h) => h.id)).toEqual(["b", "c"]);
    state = reducer(state, { type: "redo" });
    expect(acceptedHits(state).map((h) => h.id)).toEqual(["c"]);
    state = reducer(state, { type: "redo" });
    expect(acceptedHits(state)).toHaveLength(0);
  });

  it("a new decision discards the redo branch", () => {
    let state = withHits([hit("a"), hit("b")]);
    state = reducer(state, { type: "toggle", id: "a" });
    state = reducer(state, { type: "undo" });
    expect(canRedo(state)).toBe(true);
    state = reducer(state, { type: "toggle", id: "b" });
    expect(canRedo(state)).toBe(false);
  });

  it("does nothing at the ends of the history", () => {
    const state = withHits([hit("a")]);
    expect(canUndo(state)).toBe(false);
    expect(reducer(state, { type: "undo" })).toBe(state);
    expect(reducer(state, { type: "redo" })).toBe(state);
  });

  it("undoes drawn boxes as well as hits", () => {
    let state = withHits([hit("a")]);
    state = reducer(state, {
      type: "addBox",
      box: { page: 1, box: { x0: 0, y0: 0, x1: 10, y1: 10 } },
    });
    expect(state.boxes).toHaveLength(1);
    state = reducer(state, { type: "undo" });
    expect(state.boxes).toHaveLength(0);
  });
});

describe("manually added hits", () => {
  it("adds new hits and ignores ones already present", () => {
    let state = withHits([hit("a")]);
    state = reducer(state, { type: "addHits", hits: [hit("b"), hit("a")] });
    expect(state.hits.map((h) => h.id)).toEqual(["a", "b"]);
  });
});

describe("honest status", () => {
  it("flags low confidence and failed checksums as uncertain", () => {
    expect(isUncertain(hit("a", { span: span("x", { confidence: 0.5 }) }))).toBe(true);
    expect(
      isUncertain(hit("b", { span: span("x", { confidence: 0.99, checksumValid: false }) })),
    ).toBe(true);
    expect(isUncertain(hit("c", { span: span("x", { confidence: 0.99 }) }))).toBe(false);
    expect(uncertainCount(withHits([hit("a", { span: span("x", { confidence: 0.4 }) })]))).toBe(1);
  });

  it("Word: bloßes Blättern und Auswählen bestätigt keine Bereiche", () => {
    let state: State = { ...initialState, status: "ready", kind:"docx",pageCount: 3, pageSupport:[0,1,2].map(page=>({page,analysable:true,searchable:true,characters:10,imageCoverage:0})), seenPages: [0] };
    expect(unseenPageNumbers(state)).toEqual([1, 2]);
    state = reducer(state, { type: "page", page: 2 });
    expect(unseenPageNumbers(state)).toEqual([1, 2]);
    expect(state.currentPage).toBe(2);
  });

  it("Entscheidungen sind explizit und Kategorieänderungen rückgängig machbar", () => {
    const start = withHits([hit("a"), hit("b", { page: 1 })]);
    const decided = reducer(start, { type: "decide", id: "a", accepted: true, scope: "one" });
    expect(decided.hits[0]?.reviewed).toBe(true);
    expect(decided.hits[1]?.reviewed).toBe(false);
    const changed = reducer(decided, { type: "reclassify", id: "a", category: "ORGANIZATION", label: "ORGANIZATION-A", scope: "document" });
    expect(changed.hits.every((h) => h.span.type === "ORGANIZATION" && h.reviewed)).toBe(true);
    expect(reducer(changed, { type: "undo" }).hits).toEqual(decided.hits);
    expect(reducer(start, { type: "select", id: "b" }).currentPage).toBe(1);
    expect(reducer(start, { type: "select", id: "b" }).seenPages).toEqual(start.seenPages);
  });

  it("manuelle Markierung ergänzt überlappende automatische Spans", () => {
    const start = withHits([hit("a", { span: span("Nora") })]);
    const manual = hit("b", { span: span("Nora Testini", { source: "manual" }), reviewed: true });
    const next = reducer(start, { type: "addHits", hits: [manual] });
    expect(next.hits).toEqual([...start.hits,manual]);
    expect(reducer(next, { type: "undo" }).hits).toEqual(start.hits);
  });
});

/** A document that is ready to export: one page, seen, one decided hit, model
 *  loaded, no warnings. Every test below removes exactly ONE of those. */
const exportable: State = {
  ...initialState,
  status: "ready",
  nerStatus: "ready",
  pageCount: 1,
  pageSupport: [{ page: 0, searchable: true, characters: 120, imageCoverage: 0, analysable: true }],
  seenPages: [0],
  hits: [hit("a", { reviewed: true })],
};

describe("the export gate", () => {
  it("allows the export only when nothing is outstanding", () => {
    expect(exportBlockers(exportable)).toEqual([]);
    expect(canExport(exportable)).toBe(true);
  });

  it("blocks while the local model is not ready", () => {
    for (const nerStatus of ["off", "loading", "failed"] as const) {
      expect(exportBlockers({ ...exportable, nerStatus })).toContain("model");
    }
  });

  it("allows every technically analysed area without visiting it", () => {
    const twoPages: State = {
      ...exportable,
      pageCount: 2,
      pageSupport: [
        { page: 0, searchable: true, characters: 120, imageCoverage: 0, analysable: true },
        { page: 1, searchable: true, characters: 90, imageCoverage: 0, analysable: true },
      ],
      seenPages: [0],
    };
    expect(canExport({...twoPages,kind:"docx"})).toBe(true);
    expect(exportBlockers({...twoPages,kind:"pdf"})).not.toContain("unseenPages");
  });

  it("uses automatic redactions without fabricating a human decision", () => {
    const undecided = { ...exportable, hits: [hit("a", { reviewed: false })] };
    expect(canExport(undecided)).toBe(true);expect(undecided.hits[0]!.reviewed).toBe(false);
  });

  it("blocks a page that cannot be analysed at all", () => {
    const scanned: State = {
      ...exportable,
      pageSupport: [{ page: 0, searchable: false, characters: 0, imageCoverage: 0, analysable: false }],
    };
    expect(exportBlockers(scanned)).toContain("unsupportedPages");
  });

  it("blocks on an unresolved document warning, e.g. a signature", () => {
    expect(exportBlockers({ ...exportable, warnings: ["1 x signature"] })).toContain("warnings");
  });

  it("reports every reason at once instead of one after another", () => {
    const nothingDone: State = {
      ...initialState,
      status: "ready",
      pageCount: 2,
      pageSupport: [
        { page: 0, searchable: true, characters: 10, imageCoverage: 0, analysable: true },
        { page: 1, searchable: false, characters: 0, imageCoverage: 0, analysable: false },
      ],
      seenPages: [0],
      hits: [hit("a")],
      warnings: ["signature"],
    };
    expect(exportBlockers(nothingDone).sort()).toEqual(
      ["model", "unsupportedPages", "warnings"].sort(),
    );
  });

  it("a rejected hit counts as decided — deciding is not the same as accepting", () => {
    const rejected = { ...exportable, hits: [hit("a", { reviewed: true, accepted: false })] };
    expect(canExport(rejected)).toBe(true);
    expect(acceptedHits(rejected)).toEqual([]);
  });
});

describe("fail-closed delivery", () => {
  it("hands over a file only when the check ran AND found nothing", () => {
    expect(mayDeliver({ leftovers: [], checked: true })).toBe(true);
  });

  it("refuses when the independent check still found a removed value", () => {
    expect(mayDeliver({ leftovers: ["RGGLNE85M41A952H"], checked: true })).toBe(false);
  });

  it("refuses when the check never completed — silence is not evidence", () => {
    // A parser error leaves an empty leftover list too. Treating that as clean
    // is exactly how a half-cleaned file would escape.
    expect(mayDeliver({ leftovers: [], checked: false })).toBe(false);
  });
});

describe('Automatische Vorgaben und Vorkommen',()=>{
 it('gruppiert nur im aktuellen Bereich, mit einem rückgängig machbaren Schritt',()=>{
  const support=[0,1].map(page=>({page,analysable:true,characters:22,searchable:true,imageCoverage:0,graphics:[{id:'g'+page,uncertain:true,box:{x0:1,y0:1,x1:4,y1:4}}]}));
  const loaded=reducer({...initialState,kind:'docx',nerStatus:'ready'},{type:'analysed',hits:[hit('a'),hit('b'),hit('c',{page:1})],pageCount:2,pageSupport:support,documentText:''});
  expect(canExport(loaded)).toBe(true);expect(loaded.hits.every(h=>h.accepted&&!h.reviewed)).toBe(true);
  const partial=reducer(loaded,{type:'batch',ids:['a','b','g0','g1','c'],page:0,redact:false});
  expect(partial.hits.map(h=>h.accepted)).toEqual([false,false,true]);
  expect(partial.graphicChoices).toEqual({g0:{mode:'keep',boxes:[]}});
  expect(reducer(partial,{type:'undo'}).hits).toEqual(loaded.hits);
  expect(reducer(reducer(partial,{type:'undo'}),{type:'redo'}).graphicChoices).toEqual(partial.graphicChoices);
 });
 it('eine manuelle Teilmarkierung darf die andere Schwärzung nicht aufheben',()=>{
  const before=withHits([hit('a',{span:span('Nora Testini')})]),manual=hit('b',{span:span('Test',{start:5,end:9,source:'manual'})});
  const marked=reducer(before,{type:'addHits',hits:[manual]});
  expect(marked.hits.filter(h=>h.accepted)).toHaveLength(2);
  expect(acceptedHits(reducer(marked,{type:'decide',id:'b',accepted:false,scope:'one'}))).toEqual(before.hits);
 });
});

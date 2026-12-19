import {isVerifiedSample,type SampleProof} from './sample';
import {hitGroupKey} from './text-groups';
import {effectiveChoice,imageChoice,removeChoice,keepChoice,resolved,type GraphicChoice,type GraphicChoices} from '../graphics/review';
/** UI state as a reducer (handoff: useState/useReducer, no Redux).
 *  Kept separate from the components so the review logic — which decides what
 *  actually gets redacted — is unit-testable. */
import { DEFAULT_OUTPUT_MODE, type OutputMode } from "../core/output-mode";
import type { EntityType, Span } from "../core/types";
import type { BoxRedaction } from "../pdf/engine";
import type { PageSupport } from "../pdf/page-support";

export interface Hit {
  readonly id: string;
  readonly page: number;
  readonly span: Span;
  /** Stabile Kennung innerhalb des geöffneten Dokuments, z. B. PERSON-A. */
  readonly label: string;
  /** Included in the export. */
  readonly accepted: boolean;
  /** User explicitly decided about it (drives the honest review status). */
  readonly reviewed: boolean;
}

export type DocKind = "pdf" | "docx";
export type ViewMode = "original" | "marks" | "result" | "split";

/** Categories a reviewer can assign when marking text the detectors missed. */
export const MANUAL_TYPES = [
  "PERSON",
  "ORGANIZATION",
  "PROJECT",
  "ADDRESS",
  "EMAIL",
  "PHONE",
  "TAX-ID",
  "VAT-ID",
  "BANK-ACCOUNT",
  "CASE-ID",
  "DOCUMENT-ID",
  "SIGNATURE",
  "DATE",
  "AMOUNT",
  "VEHICLE-ID",
  "PROPERTY-ID",
  "IP",
  "URL",
  "CONFIDENTIAL",
] as const;
export type EntityTypeChoice = (typeof MANUAL_TYPES)[number];
/** How far an accept/reject decision reaches. */
export type Scope = "one" | "document";

/** A hit is "uncertain" when the detector itself is unsure — shown in red so a
 *  reviewer looks at it first, per DESIGN.md status semantics. */
export const UNCERTAIN_BELOW = 0.7;
export const isUncertain = (hit: Hit): boolean =>
  hit.span.confidence < UNCERTAIN_BELOW || hit.span.checksumValid === false;

export interface ExportReport {
  readonly fileName: string;
  readonly redactionCount: number;
  readonly appliedHits: number;
  /** Identifiers an INDEPENDENT re-parse still found — must be empty. */
  readonly leftovers: string[];
  /** Was a file actually handed to the user? False means the post-export check
   *  failed and NOTHING was written — a partially cleaned file is never
   *  delivered (PLAN.md §6). */
  readonly delivered: boolean;
  /** A quick export is an explicitly unreviewed working copy, never a secured result. */
  readonly reviewLevel: "quick" | "secure";
  /** Why no file was produced, when delivered is false. */
  readonly failure?: string;
  readonly unsupportedPages: number[];
  /** Which of the three output modes produced this file. */
  readonly mode: OutputMode;
  /** Known deviations and untreated areas — the handoff requires these to be
   *  named rather than silently ignored. */
  readonly notes: string[];
}

export type NerStatus = "off" | "loading" | "ready" | "failed";

/** Why the export is not allowed yet. The export is fail-closed: it is blocked
 *  unless this list is empty (PLAN.md §6, Phase 10). Kept as data rather than a
 *  boolean so the UI can name every reason instead of just greying a button. */
export type ExportBlocker =
  | "model"
  | "unresolvedGraphics"
  | "unsupportedPages"
  | "warnings";

/** Everything undo/redo has to restore. */
interface Snapshot {
  readonly graphicChoices:GraphicChoices;
  readonly hits: Hit[];
  readonly boxes: BoxRedaction[];
}

export interface State {
  status: "idle" | "analysing" | "ready" | "exporting";
  kind: DocKind;
  fileName: string | null;
  /** Plain text of the document — used for the DOCX review view. */
  documentText: string;
  pageCount: number;
  pageSupport: PageSupport[];
  hits: Hit[];
  graphicChoices:GraphicChoices;
  boxes: BoxRedaction[];
  past: Snapshot[];
  future: Snapshot[];
  view: ViewMode;
  mode: OutputMode;
  currentPage: number;
  /** Vom Nutzer ausdrücklich als geprüft bestätigte Seiten. */
  seenPages: number[];
  /** Document-level warnings (signatures, unsupported areas). */
  warnings: string[];
  selectedHitId: string | null;
  report: ExportReport | null;
  error: string | null;
  sample: SampleProof|null;
  nerStatus: NerStatus;
  /** Why the model failed, verbatim. A failure with no reason is untriageable
   *  for the user and for us. */
  nerError: string | null;
  /** 0..1 while the model downloads, so the setup step can show real progress
   *  instead of an indeterminate spinner on a ~180 MB download. */
  nerProgress: number;
}

export const initialState: State = {
  status: "idle",
  kind: "pdf",
  fileName: null,
  documentText: "",
  pageCount: 0,
  pageSupport: [],
  hits: [],
  graphicChoices:{},
  boxes: [],
  past: [],
  future: [],
  view: "marks",
  mode: "redact",
  currentPage: 0,
  seenPages: [],
  warnings: [],
  selectedHitId: null,
  report: null,
  error: null,
  sample: null,
  nerStatus: "off",
  nerError: null,
  nerProgress: 0,
};

export type Action =
  | { type: "reset" }
  | { type: "analysing"; fileName: string; kind: DocKind }
  | {
      type: "analysed";
      sample?: SampleProof;
      pageCount: number;
      pageSupport: PageSupport[];
      hits: Hit[];
      documentText: string;
      /** Flächen der aktuellen Analyse, nie aus einem vorherigen Dokument. */
      boxes?: BoxRedaction[];
      /** Things the user must know about this file before exporting. */
      warnings?: string[];
    }
  | { type: "toggle"; id: string; scope?: Scope }
  | { type: "decide"; id: string; accepted: boolean; scope: Scope }
  | { type: "reclassify"; id: string; category: EntityType; label: string; scope: Scope }
  | { type: "batch"; page?:number; ids:readonly string[]; redact:boolean }
  | { type: "decideTypes"; types: readonly EntityType[]; accepted: boolean }
  | { type: "addHits"; hits: Hit[] }
  | { type: "addBox"; box: BoxRedaction }
  | { type: "addBoxes"; source:number; boxes:BoxRedaction[]; groupId:string }
  | { type: "removeBox"; index: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "view"; view: ViewMode }
  | { type: "mode"; mode: OutputMode }
  | { type: "page"; page: number }
  | { type: "graphic"; id:string; choice:GraphicChoice }
  | { type: "select"; id: string | null }
  | { type: "exporting" }
  | { type: "report"; report: ExportReport }
  | { type: "error"; message: string }
  | { type: "notice"; message: string }
  | { type: "ner"; status: NerStatus; error?: string }
  | { type: "nerProgress"; progress: number };

/** Record the pre-change snapshot so the step can be undone, and drop any
 *  redo branch — the user just created a new history. */
function mutate(state: State, next: Partial<Snapshot>): State {
  return {
    ...state,
    ...next,
    report: null,
    past: [...state.past, { hits: state.hits, boxes: state.boxes, graphicChoices:state.graphicChoices }],
    future: [],
  };
}

export function reducer(state: State, action: Action): State {
  if (state.status === "exporting" && ["batch", "graphic", "toggle", "decide", "reclassify", "decideTypes", "addHits", "addBox", "addBoxes", "removeBox", "undo", "redo", "mode"].includes(action.type)) return state;
  switch (action.type) {
    case "reset":
      return { ...initialState, nerStatus: state.nerStatus, nerError: state.nerError, nerProgress: state.nerProgress };
    case "analysing":
      // Nur die Ausgabe-Einstellung bleibt; Dokumentdaten werden verworfen.
      return {
        ...initialState,
        nerStatus: state.nerStatus,
        nerError: state.nerError,
        nerProgress: state.nerProgress,
        mode: state.mode,
        status: "analysing",
        fileName: action.fileName,
        kind: action.kind,
      };
    case "analysed":
      return {
        ...state,
        status: "ready",
        sample: action.sample??null,
        pageCount: action.pageCount,
        pageSupport: action.pageSupport,
        hits: action.hits.map(hit=>({...hit,accepted:true,reviewed:false})),
        documentText: action.documentText,
        boxes: action.boxes ?? [],
        warnings: action.warnings ?? [],
        seenPages: [],
        selectedHitId: null,
      };
    case "toggle":
    case "decide":
    case "reclassify": {
      const target = state.hits.find((hit) => hit.id === action.id);
      if (!target) return state;
      const applies = (hit: Hit): boolean =>
        action.scope === "document"
          ? hitGroupKey(hit) === hitGroupKey(target)
          : hit.id === action.id;
      const hits = state.hits.map((hit) => !applies(hit) ? hit : action.type === "reclassify"
          ? { ...hit, span: { ...hit.span, type: action.category }, label: action.label, reviewed: true }
          : { ...hit, accepted: action.type === "decide" ? action.accepted : !target.accepted, reviewed: true });
      return mutate(state,{hits});
    }
    case "batch": {
      if(state.status!=='ready'||(action.page!==undefined&&action.page!==state.currentPage))return state;
      const ids=new Set(action.ids),choices={...state.graphicChoices};
      const hits=state.hits.map(h=>(action.page===undefined||h.page===action.page)&&ids.has(h.id)?{...h,accepted:action.redact,reviewed:true}:h);
      for(const r of state.pageSupport.filter(p=>action.page===undefined||p.page===action.page).flatMap(p=>p.graphics??[]))if(ids.has(r.id))choices[r.id]=action.redact?removeChoice():keepChoice();
      return mutate(state,{hits,graphicChoices:choices});
    }
    case "decideTypes":
      return mutate(state, {
        hits: state.hits.map((hit) => action.types.includes(hit.span.type)
          ? { ...hit, accepted: action.accepted, reviewed: true } : hit),
      });
    case "addHits": {
      const existing=state.hits;
      const known = new Set(existing.map((hit) => hit.id));
      const fresh = action.hits.filter((hit) => !known.has(hit.id));
      const changed=existing.map(h=>action.hits.some(a=>a.id===h.id)&&!h.accepted?{...h,accepted:true,reviewed:true}:h);
      if (fresh.length === 0&&changed.every((h,i)=>h===existing[i])) return state;
      return { ...mutate(state, { hits: [...changed, ...fresh].sort((a, b) => a.page - b.page || a.span.start - b.span.start) }),
        selectedHitId: (fresh[0]??action.hits[0])!.id, currentPage: (fresh[0]??action.hits[0])!.page };
    }
    case "graphic": {
      const region=state.pageSupport.flatMap(p=>p.graphics??[]).find(r=>r.id===action.id);
      if(state.status!=="ready"||!region||!resolved(region,action.choice))return state;
      return mutate(state,{graphicChoices:{...state.graphicChoices,[region.id]:action.choice}});
    }
    case "addBoxes": {
      const source=state.boxes[action.source];
      if(state.status!=='ready'||state.kind!=='pdf'||!source||!action.groupId||!action.boxes.length||action.boxes.some(b=>b.groupId!==action.groupId||!Number.isInteger(b.page)||b.page<0||b.page>=state.pageCount))return state;
      const fresh=action.boxes.filter(b=>!state.boxes.some(a=>a.groupId===action.groupId&&a.page===b.page&&JSON.stringify(a.box)===JSON.stringify(b.box)));
      return mutate(state,{boxes:[...state.boxes.map((b,i)=>i===action.source?{...b,groupId:action.groupId}:b),...fresh]});
    }
    case "addBox":
      return mutate(state, { boxes: [...state.boxes, action.box] });
    case "removeBox":
      return mutate(state, { boxes: state.boxes.filter((_, i) => i !== action.index) });
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        ...state,
        hits: previous.hits,
        report: null,
        boxes: previous.boxes,
        graphicChoices:previous.graphicChoices,
        past: state.past.slice(0, -1),
        future: [{ hits: state.hits, boxes: state.boxes, graphicChoices:state.graphicChoices }, ...state.future],
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...state,
        hits: next.hits,
        report: null,
        boxes: next.boxes,
        graphicChoices:next.graphicChoices,
        past: [...state.past, { hits: state.hits, boxes: state.boxes, graphicChoices:state.graphicChoices }],
        future: state.future.slice(1),
      };
    }
    case "view":
      return { ...state, view: action.view };
    case "mode":
      return { ...state, mode: action.mode, report: null };
    case "page":
      if (!Number.isInteger(action.page) || action.page < 0 || action.page >= state.pageCount) return state;
      return {
        ...state,
        currentPage: action.page,
      };
    case "select": {
      const hit=state.hits.find(h=>h.id===action.id);
      const area=action.id?.match(/^area-(\d+)$/);
      const page=hit?.page??(area?state.boxes[Number(area[1])]?.page:undefined)??state.pageSupport.find(p=>p.graphics?.some(r=>r.id===action.id))?.page;
      return {...state,selectedHitId:page===undefined?null:action.id,currentPage:page??state.currentPage};
    }
    case "exporting":
      return { ...state, status: "exporting", report: null };
    case "report":
      return { ...state, status: "ready", report: action.report };
    case "error":
      return { ...state, status: "idle", error: action.message };
    case "notice":
      return { ...state, error: action.message };
    case "ner":
      return {
        ...state,
        nerStatus: action.status,
        nerError: action.error ?? null,
        nerProgress: action.status === "ready" ? 1 : state.nerProgress,
      };
    case "nerProgress":
      return { ...state, nerProgress: action.progress };
    default:
      return state;
  }
}

export const acceptedHits = (state: State): Hit[] => state.hits.filter((h) => h.accepted);
export const unreviewedCount = (state: State): number =>
  state.hits.filter((h) => !h.reviewed).length;
export const uncertainCount = (state: State): number => state.hits.filter((hit) => !hit.reviewed && isUncertain(hit)).length;
export const unsupportedPageNumbers = (state: State): number[] =>
  state.pageSupport.filter((p) => !p.analysable).map((p) => p.page);
export const unseenPageNumbers = (state: State): number[] =>
  Array.from({ length: state.pageCount }, (_, i) => i).filter((p) => !state.seenPages.includes(p));
export const canUndo = (state: State): boolean => state.past.length > 0;
export const canRedo = (state: State): boolean => state.future.length > 0;
export const hasUnexportedWork = (state: State): boolean =>
  state.fileName !== null && !(state.report?.delivered && state.report.reviewLevel === "secure");

/** Everything that must be true before a file may be produced.
 *
 *  Order matters only for presentation; all reasons are reported at once so the
 *  reviewer sees the full remaining workload rather than discovering one
 *  obstacle after another. */
export function exportBlockers(state: State): ExportBlocker[] {
  const blockers: ExportBlocker[] = [];
  // A missing model would silently degrade the analysis to the regex
  // validators — names and organizations would go out untouched.
  if (state.nerStatus !== "ready" && !(isVerifiedSample(state.sample)&&state.sample.file===state.fileName&&state.sample.format===state.kind)) blockers.push("model");
  if(!state.pageCount||state.pageSupport.length!==state.pageCount||state.pageSupport.some((p,i)=>p.page!==i||!p.analysable))blockers.push("unsupportedPages");
  try{
    for(const p of state.pageSupport){
      for(const r of p.graphics??[]){
        if(!resolved(r,effectiveChoice(r,state.graphicChoices)))throw Error('graphic-decision');
        if(r.imageId===r.id)imageChoice(p.graphics!,r.id,state.graphicChoices);
      }
    }
  }catch{blockers.push("unresolvedGraphics");}
  // Scanned or otherwise unreadable areas: we cannot state what is on them.

  // Signatures and comparable document-level findings.
  if (state.warnings.length > 0) blockers.push("warnings");
  return blockers;
}

export const canExport = (state: State): boolean => state.status==="ready"&&exportBlockers(state).length === 0;

/** May the produced bytes be handed to the user?
 *
 *  Separated from the export routine so the rule is testable on its own: bytes
 *  are written ONLY when the independent re-parse found nothing and ran to
 *  completion. An empty leftover list from a check that never finished is not
 *  evidence of cleanliness, so the caller must pass `checked: false` when the
 *  verification threw. */
export function mayDeliver(check: {
  leftovers: readonly string[];
  checked: boolean;
}): boolean {
  return check.checked && check.leftovers.length === 0;
}

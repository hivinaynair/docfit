import { createStore, type StoreApi } from "zustand/vanilla";
import type { ProjectSnapshot, ReviewChange, ReviewPayload } from "./api-types";
import { ExportLimitError, type DocfitBackend } from "./backend";
import { buildPages, firstPageOf, isEmptySource } from "./derive";
import { checkSpreadsheetFile, checkTemplateFile, toFileMeta } from "./files";
import { namingOptions } from "./naming";
import type {
  AiMessage,
  AiReply,
  ApplyTo,
  ExportFormat,
  ExportResult,
  FileMeta,
  FilledDocument,
  FixSuggestion,
  Issue,
  IssueType,
  JoinSeparator,
  Match,
  MatchSource,
  PreparedDocuments,
  ProjectSummary,
  SheetInfo,
  Spreadsheet,
  SpreadsheetProblem,
  Template,
  TemplateProblem,
  TextStyle,
  User,
} from "./types";

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

export type SpreadsheetSlot =
  | { status: "empty" }
  | { status: "reading"; file: FileMeta; stage: number; fraction: number }
  | { status: "pickSheet"; file: FileMeta; sheets: SheetInfo[]; selectedId: string }
  | { status: "ready"; data: Spreadsheet }
  /** `kept`: name of the file the step had before, which "Keep …" goes back to. */
  | { status: "problem"; problem: SpreadsheetProblem; file: FileMeta; kept?: string };

export type TemplateSlot =
  | { status: "empty" }
  | { status: "reading"; file: FileMeta; stage: number; fraction: number }
  | { status: "ready"; data: Template }
  | { status: "problem"; problem: TemplateProblem; file: FileMeta; kept?: string };

export type MatchSlot =
  | { status: "idle" }
  | { status: "matching"; done: number; total: number; preview: Record<string, string> }
  | { status: "failed" }
  | { status: "review"; matches: Match[] };

export interface ReviewData {
  documents: FilledDocument[];
  issues: Issue[];
  /** Styles applied to every document, keyed by place id. */
  globalStyles: Record<string, TextStyle>;
  /** Template label overrides, keyed by place id. */
  labels: Record<string, string>;
  /** Issues the user marked "It's fine". */
  dismissed: string[];
  /** Rendered PDF per document id (real backend); the mock draws pages in HTML instead. */
  pdfUrls?: Record<string, string>;
}

export type ReviewSlot =
  | { status: "idle" }
  | { status: "preparing"; ready: number; total: number }
  | { status: "failed" }
  | ({ status: "ready" } & ReviewData);

export interface ReviewUi {
  page: number;
  /** Zoom in percent; 80 = the design's default page size (540×764). */
  zoom: number;
  activeIssueId: string | null;
  /** Whether the issue card next to the page is open. */
  issueCard: boolean;
  fixing: boolean;
  /** Suggested fixes per issue id, loaded when its card opens ("loading" while on the way). */
  fixes: Record<string, FixSuggestion[] | "loading">;
  panel: "ai" | null;
  ai: { messages: AiMessage[]; applyTo: ApplyTo; chosenPages: string; busy: boolean };
  editing: { documentId: string; placeId: string } | null;
}

export type ExportSlot =
  | { status: "closed" }
  | { status: "pick"; format: ExportFormat; fileName: string; nameBy: string[] }
  /** `askLeave`: the "Leave this page?" question is up while the file is still being made. */
  | { status: "making"; format: ExportFormat; fileName: string; progress: number; askLeave?: boolean }
  | { status: "done"; format: ExportFormat; fileName: string }
  /** The free export limit is used up for this month. */
  | { status: "limit"; format: ExportFormat; limit: number }
  /** Making the file failed; "Try again" runs the same export. */
  | { status: "failed"; format: ExportFormat; fileName: string; nameBy: string[] };

export type DialogState =
  | { kind: "replace"; target: "spreadsheet" | "template" }
  | { kind: "headerRow" }
  | { kind: "join"; placeId: string }
  | { kind: "continueMatch" }
  | null;

export interface ProjectState {
  project: ProjectSummary;
  user: User | null;
  /** This user has not got a file going yet: step 1 offers the sample. */
  firstFile: boolean;
  spreadsheet: SpreadsheetSlot;
  template: TemplateSlot;
  match: MatchSlot;
  matchUi: { pickerFor: string | null; sameTextFor: string | null; addOpen: boolean };
  review: ReviewSlot;
  reviewUi: ReviewUi;
  exportFlow: ExportSlot;
  dialog: DialogState;
  history: { past: ReviewData[]; future: ReviewData[] };
  /** Short-lived confirmation message (e.g. after "Keep it as my template"). */
  toast: string | null;
  /** Server sync: loading the project, saves in flight, and failures. */
  sync: { status: "loading" | "ready" | "missing" | "error"; saving: number; failed: boolean };
}

export const DEFAULT_REVIEW_UI: ReviewUi = {
  page: 0,
  zoom: 80,
  activeIssueId: null,
  issueCard: true,
  fixing: false,
  fixes: {},
  panel: null,
  ai: { messages: [], applyTo: "all", chosenPages: "", busy: false },
  editing: null,
};

export function initialProjectState(project: ProjectSummary): ProjectState {
  return {
    project,
    user: null,
    firstFile: false,
    spreadsheet: { status: "empty" },
    template: { status: "empty" },
    match: { status: "idle" },
    matchUi: { pickerFor: null, sameTextFor: null, addOpen: false },
    review: { status: "idle" },
    reviewUi: DEFAULT_REVIEW_UI,
    exportFlow: { status: "closed" },
    dialog: null,
    history: { past: [], future: [] },
    toast: null,
    sync: { status: "ready", saving: 0, failed: false },
  };
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export interface ProjectActions {
  /** Load the saved project from the server (real backend only). */
  load(): Promise<void>;
  /** Fill the store from a server snapshot. Only sets state, so it's safe before the store is shown. */
  hydrate(snap: ProjectSnapshot): void;
  /** Start the side effects a snapshot implies (following a running prepare job). Call from an effect; returns its cleanup. */
  resume(): () => void;
  openDialog(d: DialogState): void;
  closeDialog(): void;
  showToast(text: string | null): void;

  // Step 1
  uploadSpreadsheet(file: File | FileMeta): void;
  cancelSpreadsheet(): void;
  resetSpreadsheet(): void;
  selectSheet(id: string): void;
  useSelectedSheet(): void;
  setHeaderRow(row: number): Promise<void>;
  removeSpreadsheet(): void;
  keepAsTemplate(): void;
  trySample(): void;

  // Step 2
  uploadTemplate(file: File | FileMeta): void;
  cancelTemplate(): void;
  resetTemplate(): void;
  removeTemplate(): void;
  keepAsSpreadsheet(): void;

  // Step 3
  startMatching(): void;
  cancelMatching(): void;
  setPicker(placeId: string | null): void;
  setSameText(placeId: string | null): void;
  setAddOpen(open: boolean): void;
  setMatchSource(placeId: string, source: MatchSource): void;
  joinColumns(placeId: string, columnIds: string[], separator: JoinSeparator): void;
  confirmMatch(placeId: string): void;
  deleteMatch(placeId: string): void;
  addMatch(placeId: string): void;
  /** Returns true when the user can go straight on; otherwise opens the confirm. */
  requestContinue(): boolean;

  // Step 4
  startPreparing(): void;
  cancelPreparing(): void;
  goToPage(page: number): void;
  /** The page scrolled into view: updates the current page without leaving an edit. */
  seePage(page: number): void;
  setZoom(zoom: number): void;
  goToIssue(direction: 1 | -1): void;
  openIssue(issueId: string): void;
  closeIssueCard(): void;
  /** Loads the suggested fixes for an issue (once). */
  loadFixes(issueId: string): Promise<void>;
  /** `fix`: the suggestion the user picked; none = the engine's own choice. */
  fixIssue(issueId: string, fix?: FixSuggestion): Promise<void>;
  fixAllOfType(type: IssueType, fix?: FixSuggestion): Promise<void>;
  dismissIssue(issueId: string): void;
  /** Skip this issue and every open one of its type on the same place (one per document). */
  dismissIssuesLike(issueId: string): void;
  startEdit(documentId: string, placeId: string): void;
  stopEdit(): void;
  editValue(documentId: string, placeId: string, value: string): void;
  styleValue(documentId: string, placeId: string, patch: TextStyle): void;
  openAi(): void;
  closeAi(): void;
  setApplyTo(applyTo: ApplyTo): void;
  setChosenPages(pages: string): void;
  sendAi(text: string): Promise<void>;
  undo(): void;
  redo(): void;
  /** Send any grouped edits now and wait until every save has finished. False if one failed. */
  saveDraft(): Promise<boolean>;
  /** Send any grouped edits now, without waiting (the page is being hidden or closed). */
  flushSaves(): void;
  /** Whether some change has not reached the server yet (grouped, on its way, or failed). */
  hasUnsavedChanges(): boolean;

  // Step 5
  openExport(): void;
  setExport(patch: Partial<{ format: ExportFormat; fileName: string; nameBy: string[] }>): void;
  startExport(): Promise<void>;
  /** "Download again" after an export finished. */
  exportAgain(): Promise<void>;
  /** After a failed export: run the same one again. */
  retryExport(): Promise<void>;
  /** While the file is being made: ask (or stop asking) whether to leave the page. */
  askLeaveExport(on: boolean): void;
  closeExport(): void;
}

export type ProjectStore = StoreApi<ProjectState & ProjectActions>;

let idSeq = 0;
const nextId = (p: string) => `${p}-${++idSeq}`;

/** Parse "1-5, 8" into page indexes (0-based) within `total`. */
export function parsePageList(text: string, total: number): number[] {
  const out = new Set<number>();
  for (const part of text.split(",")) {
    const [a, b] = part.split("-").map((x) => parseInt(x.trim(), 10));
    if (Number.isNaN(a)) continue;
    const end = Number.isNaN(b) ? a : b;
    for (let i = Math.min(a, end); i <= Math.max(a, end); i++) if (i >= 1 && i <= total) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

function exportBaseName(state: ProjectState) {
  const d = new Date();
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${state.project.name} ${date}`;
}

function humanizeFileName(name: string) {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function createProjectStore(
  initial: ProjectState,
  backend: DocfitBackend
): ProjectStore {
  const aborts: Partial<Record<"sheet" | "template" | "match" | "prepare" | "export", AbortController>> = {};
  const abort = (k: keyof typeof aborts) => {
    aborts[k]?.abort();
    delete aborts[k];
  };
  const controller = (k: keyof typeof aborts) => {
    abort(k);
    const c = new AbortController();
    aborts[k] = c;
    return c;
  };
  let lastExport: { format: ExportFormat; fileName: string; nameBy: string[] } | null = null;
  let lastResult: ExportResult | null = null;
  const isAbort = (e: unknown) => e instanceof Error && e.name === "AbortError";
  /** Why a read threw: the server answered with an error, or the request never got there. */
  const readFailure = (e: unknown) => (typeof (e as { status?: unknown } | null)?.status === "number" ? "serverFailed" : "readFailed");
  /** The server's "readFailed" means the file arrived and reading it failed there. */
  const serverSide = <P extends string>(problem: P) => (problem === "readFailed" ? "serverFailed" : problem);
  const sync = backend.sync;

  return createStore<ProjectState & ProjectActions>()((set, get) => {
    /** Run a server save, counting it for the "Saving…" indicator. */
    /* "Couldn't save" stays up until a later save succeeds: a review save that failed is sent
       again (see persistReview), so the warning goes only once the server has everything. */
    /* `edits`: the save carries the user's own changes (review edits), which a 409 throws away. */
    const track = <T,>(p: Promise<T>, opts: { onFail?: (e: unknown) => void; edits?: boolean } = {}): Promise<T | undefined> => {
      const bump = (d: number, failed?: boolean) => {
        const cur = get().sync;
        set({ sync: { ...cur, saving: Math.max(0, cur.saving + d), failed: failed ?? cur.failed } });
      };
      bump(1);
      return p.then(
        (v) => {
          bump(-1, unsavedBase ? undefined : false);
          return v;
        },
        (e) => {
          const already = get().sync.failed;
          bump(-1, true);
          opts.onFail?.(e);
          // Once is enough: the retries that follow fail quietly until one gets through.
          if (!isAbort(e) && !steppedBack(e, opts.edits) && !already) set({ toast: "We couldn't save your last change. Check your connection and try again." });
          return undefined;
        }
      );
    };

    const persistMatches = () => {
      const m = get().match;
      if (sync && m.status === "review") void track(sync.saveMatches(m.matches));
    };

    /** Fresh render results from the server: pages, page counts and issues (not the user's values). */
    const mergeRender = (payload: ReviewPayload) => {
      const r = get().review;
      if (r.status !== "ready") return;
      const byId = new Map(payload.documents.map((d) => [d.id, d]));
      const documents = r.documents.map((d) => {
        const s = byId.get(d.id);
        return s && s.pageCount !== d.pageCount ? { ...d, pageCount: s.pageCount } : d;
      });
      set({ review: { ...r, documents, issues: payload.issues, pdfUrls: payload.pdfUrls } });
      settleActiveIssue();
    };

    /** The place last typed in: an issue found there after its save is the one to show. */
    let lastEdit: { documentId: string; placeId: string } | null = null;
    /* Issues came or went without the user choosing one (a save's re-check, undo): keep one active
       while any are open, so the bar never says "– of N" with no card. The page stays where it is. */
    const settleActiveIssue = () => {
      const ui = get().reviewUi;
      const list = openIssues();
      if (ui.activeIssueId && list.some((i) => i.id === ui.activeIssueId)) return;
      const next = list.find((i) => i.documentId === lastEdit?.documentId && i.placeId === lastEdit?.placeId) ?? list[0];
      if ((next?.id ?? null) !== ui.activeIssueId) set({ reviewUi: { ...ui, activeIssueId: next?.id ?? null } });
    };

    const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

    /** Send what changed between two review states to the server (undo/redo included). */
    /* One save at a time, and each one re-renders pages on the server (seconds). Changes made
       while a save is on its way are sent together as the next save, not queued one by one. */
    let saveInFlight = false;
    let unsentBase: ReviewData | null = null;
    /* After a failed save, what the server still has. Later saves send everything changed since
       then (not only their own change), so the failed change is never dropped. */
    let unsavedBase: ReviewData | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 4000;
    /** Send what the server is missing again, without waiting for another edit. */
    const retrySave = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      const r = get().review;
      if (!unsavedBase || r.status !== "ready") return;
      const { status: _s, ...cur } = r;
      void _s;
      persistReview(cur, cur);
    };
    const scheduleRetry = () => {
      if (retryTimer) return;
      retryTimer = setTimeout(retrySave, retryDelay);
      retryDelay = Math.min(30_000, retryDelay * 2);
      if (typeof window !== "undefined") window.addEventListener("online", retrySave);
    };
    const stopRetry = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      retryDelay = 4000;
      if (typeof window !== "undefined") window.removeEventListener("online", retrySave);
    };
    const savedAll = () => {
      unsavedBase = null;
      stopRetry();
      if (get().sync.failed) set({ sync: { ...get().sync, failed: false } });
    };
    const persistReview = (prev: ReviewData, next: ReviewData) => {
      if (!sync) return;
      if (saveInFlight || fixRunning) {
        unsentBase ??= prev;
        return;
      }
      const from = unsavedBase ?? prev;
      const change: ReviewChange = {};
      const before = new Map(from.documents.map((d) => [d.id, d]));
      const docs = next.documents.filter((d) => {
        const p = before.get(d.id);
        return !p || !same(p.values, d.values) || !same(p.styles, d.styles);
      });
      if (docs.length) change.documents = docs.map((d) => ({ id: d.id, values: d.values, styles: d.styles }));
      if (!same(from.globalStyles, next.globalStyles)) change.globalStyles = next.globalStyles;
      if (!same(from.labels, next.labels)) change.labels = next.labels;
      if (!same(from.dismissed, next.dismissed)) change.dismissed = next.dismissed;
      if (!Object.keys(change).length) {
        // e.g. undo back to what the server has: nothing is left to send
        if (unsavedBase) savedAll();
        return;
      }
      saveInFlight = true;
      let conflict = false;
      void track(sync.saveReview(change), {
        edits: true,
        onFail: (e) => {
          conflict = (e as { status?: number } | null)?.status === 409;
        },
      }).then((payload) => {
        saveInFlight = false;
        if (payload === undefined) {
          // Failed: keep what the server still has and try again shortly (or when back online).
          // A 409 means the documents were made again: the page reloads them instead.
          if (!conflict) {
            unsavedBase = from;
            scheduleRetry();
          }
        } else savedAll();
        if (payload) mergeRender(payload);
        const base = unsentBase;
        unsentBase = null;
        const r = get().review;
        if (!base || r.status !== "ready") return;
        const { status: _s, ...cur } = r;
        void _s;
        persistReview(base, cur);
      });
    };

    /* While a fix runs, edits wait (like during a save): the fix's result replaces the documents,
       then what the user changed meanwhile is put back on top and sent as one save. */
    let fixRunning = false;
    /** The fixed documents, keeping each value and style the user changed while the fix ran. */
    const keepEdits = (start: FilledDocument[], fixed: FilledDocument[], local: FilledDocument[]) => {
      const before = new Map(start.map((d) => [d.id, d]));
      const mine = new Map(local.map((d) => [d.id, d]));
      const pick = <T,>(was: Record<string, T>, now: Record<string, T>, out: Record<string, T>) => {
        const res = { ...out };
        for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
          if (same(was[k], now[k])) continue;
          if (k in now) res[k] = now[k];
          else delete res[k];
        }
        return res;
      };
      return fixed.map((f) => {
        const s = before.get(f.id);
        const l = mine.get(f.id);
        if (!s || !l || (same(s.values, l.values) && same(s.styles, l.styles))) return f;
        return { ...f, values: pick(s.values, l.values, f.values), styles: pick(s.styles, l.styles, f.styles) };
      });
    };
    const runFix = async (list: Issue[], fix: FixSuggestion | undefined, failed: string) => {
      const r = get().review;
      if (r.status !== "ready") return;
      fixRunning = true;
      let fixedDocs: FilledDocument[] | null = null;
      try {
        const res = await backend.fixIssues(list, { documents: r.documents, issues: r.issues, pdfUrls: r.pdfUrls }, { fix });
        fixedDocs = res.documents;
        commitReview(
          (d) => ({ ...d, documents: keepEdits(r.documents, res.documents, d.documents), issues: res.issues, pdfUrls: res.pdfUrls ?? d.pdfUrls }),
          { persist: false }
        );
      } catch {
        set({ toast: failed });
      }
      fixRunning = false;
      // Send what was changed during the fix, measured from what the server now has.
      const held = unsentBase;
      unsentBase = null;
      const cur = get().review;
      if (!held || cur.status !== "ready") return;
      const { status: _s, ...now } = cur;
      void _s;
      persistReview(fixedDocs ? { ...held, documents: fixedDocs } : held, now);
    };

    const readyReview = (p: ReviewPayload): ReviewSlot => ({
      status: "ready",
      documents: p.documents,
      issues: p.issues,
      globalStyles: p.globalStyles,
      labels: p.labels,
      dismissed: p.dismissed,
      pdfUrls: p.pdfUrls,
    });

    const followPrepare = (run: (c: AbortController) => Promise<PreparedDocuments>) => {
      const c = controller("prepare");
      run(c)
        .then(({ documents, issues, pdfUrls }) => {
          set({
            review: { status: "ready", documents, issues, globalStyles: {}, labels: {}, dismissed: [], pdfUrls },
            reviewUi: { ...DEFAULT_REVIEW_UI, activeIssueId: issues[0]?.id ?? null },
          });
          showIssue(issues[0]);
        })
        .catch((e) => {
          if (!isAbort(e) && !steppedBack(e)) set({ review: { status: "failed" } });
        });
      return c;
    };

    /** The snapshot's prepare job, for `resume` to follow. */
    let pendingJob: ProjectSnapshot["prepareJob"] = null;
    const hydrate = (snap: ProjectSnapshot) => {
      unsavedBase = null;
      stopRetry();
      kept.sheet = null;
      kept.template = null;
      const review: ReviewSlot = snap.review
        ? readyReview(snap.review)
        : snap.prepareJob?.status === "failed"
          ? { status: "failed" }
          : snap.prepareJob
            ? { status: "preparing", ready: snap.prepareJob.progress, total: snap.prepareJob.total }
            : { status: "idle" };
      set({
        project: snap.project,
        user: { name: snap.user.name, initials: snap.user.initials, email: snap.user.email, image: snap.user.image },
        firstFile: snap.firstFile ?? false,
        spreadsheet: snap.spreadsheet,
        template: snap.template,
        match: snap.matches ? { status: "review", matches: snap.matches } : { status: "idle" },
        review,
        reviewUi: { ...DEFAULT_REVIEW_UI, ai: { ...DEFAULT_REVIEW_UI.ai, messages: snap.chat } },
        history: { past: [], future: [] },
        sync: { status: "ready", saving: 0, failed: false },
      });
      if (review.status === "ready") showIssue(openIssues()[0]);
      pendingJob = snap.prepareJob ?? null;
    };

    const resume = () => {
      const job = pendingJob;
      if (get().review.status !== "preparing") return () => {};
      if (sync && job && (job.status === "queued" || job.status === "running")) {
        const total = job.total;
        followPrepare((c) =>
          sync.watchPrepare(job, {
            signal: c.signal,
            onProgress: (ready) => set({ review: { status: "preparing", ready, total } }),
          })
        );
      }
      return () => abort("prepare");
    };

    /**
     * The server moved the project back a step (it read the template again and the places
     * changed, or the documents are being prepared again): show what it has now.
     */
    /* `lostEdits`: the rejected save carried the user's changes; they are gone, so say so. */
    const steppedBack = (e: unknown, lostEdits = false): boolean => {
      const err = e as { status?: number; body?: { error?: string } | null } | null;
      const code = err?.body?.error;
      if (!sync || err?.status !== 409 || (code !== "no_matches" && code !== "not_prepared")) return false;
      void sync
        .load()
        .then((snap) => {
          hydrate(snap);
          resume();
          if (get().match.status === "idle") set({ toast: "We read your template again and its places changed. Match your columns again." });
          else if (lostEdits) set({ toast: "Your documents were made again, so your last change wasn't kept. Make it again if you still need it." });
        })
        .catch(() => {});
      return true;
    };

    /** Anything downstream of the files is invalid once a file changes. */
    const resetDownstream = () => {
      abort("match");
      abort("prepare");
      set({
        match: { status: "idle" },
        matchUi: { pickerFor: null, sameTextFor: null, addOpen: false },
        review: { status: "idle" },
        reviewUi: DEFAULT_REVIEW_UI,
        history: { past: [], future: [] },
      });
    };

    /**
     * What steps 1 and 2 showed before a new file started reading. The old file and everything
     * built on it stay (here and on the server) until the new one is accepted, so cancelling or
     * a file we can't read goes back to it.
     */
    const kept: { sheet: SpreadsheetSlot | null; template: TemplateSlot | null } = { sheet: null, template: null };
    /** Remember what a step shows before a new file takes its place (a file already kept stays kept). */
    const keepSheet = () => {
      const before = get().spreadsheet;
      if (before.status === "ready") kept.sheet = before;
      else if (before.status === "empty") kept.sheet = null;
    };
    const keepTemplate = () => {
      const before = get().template;
      if (before.status === "ready") kept.template = before;
      else if (before.status === "empty") kept.template = null;
    };
    const keptSheetName = () =>
      kept.sheet?.status === "ready" ? kept.sheet.data.file.name : kept.sheet?.status === "pickSheet" ? kept.sheet.file.name : undefined;
    const keptTemplateName = () => (kept.template?.status === "ready" ? kept.template.data.file.name : undefined);
    const backToSheet = (): SpreadsheetSlot => {
      const slot = kept.sheet ?? { status: "empty" };
      kept.sheet = null;
      return slot;
    };
    const backToTemplate = (): TemplateSlot => {
      const slot = kept.template ?? { status: "empty" };
      kept.template = null;
      return slot;
    };

    /** The server accepted a file after the user cancelled it, so the screen is behind. */
    let behind = false;
    const catchUp = async () => {
      if (!sync || !behind || get().spreadsheet.status === "reading" || get().template.status === "reading") return;
      behind = false;
      try {
        hydrate(await sync.load());
        resume();
        set({ toast: "That file was already added before you cancelled, so we kept it." });
      } catch {
        /* the next load shows what the server has */
      }
    };
    /** A cancelled file still reached the server: take it back if nothing was there, else show it. */
    const settleCancelled = async (kind: "spreadsheet" | "template", hadFile: boolean) => {
      if (!sync) return;
      if (!hadFile && get()[kind].status === "empty") {
        await track(kind === "spreadsheet" ? sync.removeSpreadsheet() : sync.removeTemplate());
        return;
      }
      behind = true;
      await catchUp();
    };

    const readSpreadsheetFile = async (input: File | FileMeta) => {
      const file = toFileMeta(input);
      keepSheet();
      const hadFile = !!kept.sheet;
      const c = controller("sheet");
      set({ spreadsheet: { status: "reading", file, stage: 0, fraction: 0 } });
      try {
        const res = await backend.readSpreadsheet(input, {
          signal: c.signal,
          onProgress: ({ stage, fraction }) => {
            if (!c.signal.aborted) set({ spreadsheet: { status: "reading", file, stage, fraction } });
          },
        });
        if (c.signal.aborted) {
          if (res.kind !== "problem") void settleCancelled("spreadsheet", hadFile);
          return;
        }
        if (res.kind === "problem") {
          set({ spreadsheet: { status: "problem", problem: serverSide(res.problem), file, kept: keptSheetName() } });
          return;
        }
        // Accepted: the new file replaces the old one and everything built on it.
        kept.sheet = null;
        resetDownstream();
        if (res.kind === "ok") {
          set({ spreadsheet: { status: "ready", data: res.spreadsheet } });
          if (get().project.name === "Untitled project") {
            set({ project: { ...get().project, name: humanizeFileName(file.name) } });
          }
        } else {
          set({ spreadsheet: { status: "pickSheet", file, sheets: res.sheets, selectedId: res.suggestedSheetId } });
        }
      } catch (e) {
        if (!isAbort(e) && !c.signal.aborted) set({ spreadsheet: { status: "problem", problem: readFailure(e), file, kept: keptSheetName() } });
      } finally {
        void catchUp();
      }
    };

    const readTemplateFile = async (input: File | FileMeta) => {
      const file = toFileMeta(input);
      keepTemplate();
      const hadFile = !!kept.template;
      const c = controller("template");
      set({ template: { status: "reading", file, stage: 0, fraction: 0 } });
      try {
        const res = await backend.readTemplate(input, {
          signal: c.signal,
          onProgress: ({ stage, fraction }) => {
            if (!c.signal.aborted) set({ template: { status: "reading", file, stage, fraction } });
          },
        });
        if (c.signal.aborted) {
          if (res.kind === "ok") void settleCancelled("template", hadFile);
          return;
        }
        if (res.kind !== "ok") {
          set({ template: { status: "problem", problem: serverSide(res.problem), file, kept: keptTemplateName() } });
          return;
        }
        // Accepted: the new file replaces the old one and everything built on it.
        kept.template = null;
        resetDownstream();
        set({ template: { status: "ready", data: res.template } });
      } catch (e) {
        if (!isAbort(e) && !c.signal.aborted) set({ template: { status: "problem", problem: readFailure(e), file, kept: keptTemplateName() } });
      } finally {
        void catchUp();
      }
    };

    /** Update the ready review data, recording an undo step. `persist: false` for server results. */
    /* Toolbar clicks (bold, size, align…) arrive in bursts. Each save re-renders the page on the
       server, so they're grouped: one save once the clicks stop, or when editing ends. */
    let pendingBase: ReviewData | null = null;
    let pendingTimer: ReturnType<typeof setTimeout> | null = null;
    const flushPending = () => {
      if (pendingTimer) clearTimeout(pendingTimer);
      pendingTimer = null;
      const base = pendingBase;
      pendingBase = null;
      const r = get().review;
      if (!base || r.status !== "ready") return;
      const { status: _s, ...cur } = r;
      void _s;
      persistReview(base, cur);
    };

    const commitReview = (fn: (r: ReviewData) => ReviewData, opts: { persist?: boolean; batch?: boolean } = {}) => {
      const r = get().review;
      if (r.status !== "ready") return;
      const { status: _s, ...data } = r;
      void _s;
      const next = fn(data);
      if (opts.batch) {
        pendingBase ??= data;
        if (pendingTimer) clearTimeout(pendingTimer);
        pendingTimer = setTimeout(flushPending, 900);
      } else {
        // Anything else saves at once; send the grouped changes first so they stay in order.
        flushPending();
      }
      set({
        review: { status: "ready", ...next },
        history: { past: [...get().history.past.slice(-30), data], future: [] },
      });
      if (!opts.batch && opts.persist !== false) persistReview(data, next);
    };

    const openIssues = () => {
      const r = get().review;
      if (r.status !== "ready") return [];
      return r.issues.filter((i) => !r.dismissed.includes(i.id));
    };

    const showIssue = (issue: Issue | undefined) => {
      const r = get().review;
      if (!issue || r.status !== "ready") {
        set({ reviewUi: { ...get().reviewUi, activeIssueId: null } });
        return;
      }
      const pages = buildPages(r.documents);
      set({
        reviewUi: {
          ...get().reviewUi,
          activeIssueId: issue.id,
          issueCard: true,
          page: firstPageOf(pages, issue.documentId),
          editing: null,
        },
      });
    };

    /** After issues change, keep the active issue sensible. */
    const afterIssuesChanged = (preferIndex: number) => {
      const list = openIssues();
      showIssue(list[Math.min(preferIndex, list.length - 1)]);
    };

    const pagesFor = (applyTo: ApplyTo): number[] => {
      const r = get().review;
      if (r.status !== "ready") return [];
      const pages = buildPages(r.documents);
      if (applyTo === "all") return pages.map((_, i) => i);
      if (applyTo === "this") return [get().reviewUi.page];
      return parsePageList(get().reviewUi.ai.chosenPages, pages.length);
    };

    return {
      ...initial,

      load: async () => {
        if (!sync) return;
        set({ sync: { ...get().sync, status: "loading" } });
        try {
          hydrate(await sync.load());
          resume();
        } catch (e) {
          const status = (e as { status?: number }).status;
          set({ sync: { status: status === 404 ? "missing" : "error", saving: 0, failed: false } });
        }
      },
      hydrate,
      resume,
      openDialog: (dialog) => set({ dialog }),
      closeDialog: () => set({ dialog: null }),
      showToast: (toast) => set({ toast }),

      /* ---------------------------- Step 1 ---------------------------- */
      uploadSpreadsheet: (input) => {
        if (typeof File !== "undefined" && input instanceof File) backend.rememberFile?.(input);
        const file = toFileMeta(input);
        set({ dialog: null });
        const problem = checkSpreadsheetFile(file);
        if (problem) {
          // The file in use stays until a new one is accepted: "Keep …" and cancelling go back to it.
          keepSheet();
          set({ spreadsheet: { status: "problem", problem, file, kept: keptSheetName() } });
          return;
        }
        void readSpreadsheetFile(input);
      },
      cancelSpreadsheet: () => {
        abort("sheet");
        set({ spreadsheet: backToSheet() });
        void catchUp();
      },
      resetSpreadsheet: () => {
        abort("sheet");
        set({ spreadsheet: backToSheet() });
        void catchUp();
      },
      selectSheet: (id) => {
        const s = get().spreadsheet;
        if (s.status === "pickSheet") set({ spreadsheet: { ...s, selectedId: id } });
      },
      useSelectedSheet: () => {
        const s = get().spreadsheet;
        if (s.status !== "pickSheet") return;
        const sheet = s.sheets.find((x) => x.id === s.selectedId);
        if (!sheet) return;
        const file = s.file;
        const c = controller("sheet");
        kept.sheet = s; // cancelling goes back to the sheet picker
        set({ spreadsheet: { status: "reading", file, stage: 0, fraction: 0 } });
        backend
          .readSheet(file, sheet, {
            signal: c.signal,
            onProgress: ({ stage, fraction }) => {
              if (!c.signal.aborted) set({ spreadsheet: { status: "reading", file, stage, fraction } });
            },
          })
          .then((data) => {
            if (c.signal.aborted) return;
            kept.sheet = null;
            set({ spreadsheet: { status: "ready", data } });
          })
          .catch((e) => {
            if (!isAbort(e) && !c.signal.aborted) set({ spreadsheet: { status: "problem", problem: readFailure(e), file } });
          });
      },
      setHeaderRow: async (row) => {
        const s = get().spreadsheet;
        if (s.status !== "ready") return;
        set({ dialog: null });
        if (row === s.data.headerRow) return;
        try {
          const data = await backend.setHeaderRow(s.data, row);
          resetDownstream();
          set({ spreadsheet: { status: "ready", data } });
        } catch {
          set({ toast: "We couldn't use that row. Try again." });
        }
      },
      removeSpreadsheet: () => {
        abort("sheet");
        kept.sheet = null;
        resetDownstream();
        set({ spreadsheet: { status: "empty" }, dialog: null });
        if (sync) void track(sync.removeSpreadsheet());
      },
      keepAsTemplate: () => {
        const s = get().spreadsheet;
        if (s.status !== "problem") return;
        const file = s.file;
        set({ spreadsheet: backToSheet(), toast: `We'll use ${file.name} as your template in step 2.` });
        void readTemplateFile(file);
      },
      trySample: () => {
        const name = "Class 10 hall tickets";
        set({ project: { ...get().project, name } });
        if (sync) {
          void (async () => {
            await track(sync.rename(name));
            const files = await sync.sampleFiles();
            void readSpreadsheetFile(files.spreadsheet);
            void readTemplateFile(files.template);
          })();
          return;
        }
        void readSpreadsheetFile({ name: "Class10_Students.xlsx", size: 48 * 1024, ext: "xlsx" });
        void readTemplateFile({ name: "Hall_ticket_template.docx", size: 36 * 1024, ext: "docx" });
      },

      /* ---------------------------- Step 2 ---------------------------- */
      uploadTemplate: (input) => {
        if (typeof File !== "undefined" && input instanceof File) backend.rememberFile?.(input);
        const file = toFileMeta(input);
        set({ dialog: null });
        const problem = checkTemplateFile(file);
        if (problem) {
          keepTemplate();
          set({ template: { status: "problem", problem, file, kept: keptTemplateName() } });
          return;
        }
        void readTemplateFile(input);
      },
      cancelTemplate: () => {
        abort("template");
        set({ template: backToTemplate() });
        void catchUp();
      },
      resetTemplate: () => {
        abort("template");
        set({ template: backToTemplate() });
        void catchUp();
      },
      removeTemplate: () => {
        abort("template");
        kept.template = null;
        resetDownstream();
        set({ template: { status: "empty" }, dialog: null });
        if (sync) void track(sync.removeTemplate());
      },
      keepAsSpreadsheet: () => {
        const t = get().template;
        if (t.status !== "problem") return;
        const file = t.file;
        set({ template: backToTemplate() });
        void readSpreadsheetFile(file);
      },

      /* ---------------------------- Step 3 ---------------------------- */
      startMatching: () => {
        const { spreadsheet: s, template: t } = get();
        if (s.status !== "ready" || t.status !== "ready") return;
        const c = controller("match");
        const total = t.data.places.length;
        set({
          match: { status: "matching", done: 0, total, preview: {} },
          matchUi: { pickerFor: null, sameTextFor: null, addOpen: false },
        });
        backend
          .matchFields(s.data, t.data, {
            signal: c.signal,
            onProgress: ({ done, preview }) => set({ match: { status: "matching", done, total, preview } }),
          })
          .then((matches) => set({ match: { status: "review", matches } }))
          .catch((e) => {
            if (!isAbort(e)) set({ match: { status: "failed" } });
          });
      },
      cancelMatching: () => {
        abort("match");
        set({ match: { status: "idle" } });
      },
      setPicker: (pickerFor) => set({ matchUi: { ...get().matchUi, pickerFor, sameTextFor: null } }),
      setSameText: (sameTextFor) => set({ matchUi: { ...get().matchUi, sameTextFor, pickerFor: null } }),
      setAddOpen: (addOpen) => set({ matchUi: { ...get().matchUi, addOpen } }),
      setMatchSource: (placeId, source) => {
        const m = get().match;
        if (m.status !== "review") return;
        set({
          match: {
            status: "review",
            matches: m.matches.map((x) => (x.placeId === placeId ? { ...x, source, unsure: false } : x)),
          },
          matchUi: { pickerFor: null, sameTextFor: null, addOpen: false },
          review: { status: "idle" },
        });
        persistMatches();
      },
      joinColumns: (placeId, columnIds, separator) => {
        get().setMatchSource(placeId, { kind: "join", columnIds, separator });
        set({ dialog: null });
      },
      confirmMatch: (placeId) => {
        const m = get().match;
        if (m.status !== "review") return;
        set({
          match: { status: "review", matches: m.matches.map((x) => (x.placeId === placeId ? { ...x, unsure: false } : x)) },
        });
        persistMatches();
      },
      deleteMatch: (placeId) => {
        const m = get().match;
        if (m.status !== "review") return;
        set({
          match: { status: "review", matches: m.matches.filter((x) => x.placeId !== placeId) },
          review: { status: "idle" },
        });
        persistMatches();
      },
      addMatch: (placeId) => {
        const m = get().match;
        const t = get().template;
        if (m.status !== "review" || t.status !== "ready") return;
        const order = t.data.places.map((p) => p.id);
        const matches = [...m.matches, { placeId, source: { kind: "none" } as MatchSource, unsure: false }].sort(
          (a, b) => order.indexOf(a.placeId) - order.indexOf(b.placeId)
        );
        set({ match: { status: "review", matches }, matchUi: { pickerFor: placeId, sameTextFor: null, addOpen: false } });
        persistMatches();
      },
      requestContinue: () => {
        const m = get().match;
        const t = get().template;
        if (m.status !== "review" || t.status !== "ready") return false;
        // a deleted row is the teacher's choice: only rows still in the table can hold the way up
        const needsConfirm = m.matches.some((x) => x.unsure || isEmptySource(x.source));
        if (needsConfirm) {
          set({ dialog: { kind: "continueMatch" } });
          return false;
        }
        return true;
      },

      /* ---------------------------- Step 4 ---------------------------- */
      startPreparing: () => {
        const { spreadsheet: s, template: t, match: m } = get();
        if (s.status !== "ready" || t.status !== "ready" || m.status !== "review") return;
        const total = s.data.rows.length;
        set({
          review: { status: "preparing", ready: 0, total },
          reviewUi: { ...DEFAULT_REVIEW_UI, ai: { ...DEFAULT_REVIEW_UI.ai, messages: [] } },
          history: { past: [], future: [] },
        });
        followPrepare((c) =>
          backend.prepareDocuments(
            { spreadsheet: s.data, template: t.data, matches: m.matches },
            { signal: c.signal, onProgress: (ready) => set({ review: { status: "preparing", ready, total } }) }
          )
        );
      },
      cancelPreparing: () => {
        abort("prepare");
        set({ review: { status: "idle" } });
      },
      goToPage: (page) => {
        const r = get().review;
        if (r.status !== "ready") return;
        const total = buildPages(r.documents).length;
        const p = Math.max(0, Math.min(total - 1, page));
        set({ reviewUi: { ...get().reviewUi, page: p, editing: null } });
      },
      seePage: (page) => {
        if (get().reviewUi.page !== page) set({ reviewUi: { ...get().reviewUi, page } });
      },
      setZoom: (zoom) => set({ reviewUi: { ...get().reviewUi, zoom: Math.max(40, Math.min(160, zoom)) } }),
      goToIssue: (direction) => {
        const list = openIssues();
        if (!list.length) return;
        const cur = list.findIndex((i) => i.id === get().reviewUi.activeIssueId);
        const next = cur < 0 ? 0 : (cur + direction + list.length) % list.length;
        showIssue(list[next]);
      },
      openIssue: (issueId) => showIssue(openIssues().find((i) => i.id === issueId)),
      closeIssueCard: () => set({ reviewUi: { ...get().reviewUi, issueCard: false } }),
      loadFixes: async (issueId) => {
        const r = get().review;
        if (r.status !== "ready" || get().reviewUi.fixes[issueId]) return;
        const issue = r.issues.find((i) => i.id === issueId);
        if (!issue) return;
        const put = (v: FixSuggestion[] | "loading") => set({ reviewUi: { ...get().reviewUi, fixes: { ...get().reviewUi.fixes, [issueId]: v } } });
        put("loading");
        try {
          put(await backend.suggestFixes(issue, { documents: r.documents, issues: r.issues, pdfUrls: r.pdfUrls }));
        } catch {
          put([]); // the card falls back to "Edit by hand"
        }
      },
      fixIssue: async (issueId, fix) => {
        const r = get().review;
        if (r.status !== "ready") return;
        const issue = r.issues.find((i) => i.id === issueId);
        if (!issue) return;
        const index = openIssues().findIndex((i) => i.id === issueId);
        set({ reviewUi: { ...get().reviewUi, fixing: true } });
        await runFix([issue], fix, "We couldn't fix that. Try again.");
        // The pages changed, so the suggestions are worked out again.
        set({ reviewUi: { ...get().reviewUi, fixing: false, fixes: {} } });
        afterIssuesChanged(index);
      },
      fixAllOfType: async (type, fix) => {
        const r = get().review;
        if (r.status !== "ready") return;
        const list = openIssues().filter((i) => i.type === type);
        set({ reviewUi: { ...get().reviewUi, fixing: true } });
        // A shorter wording belongs to one value: for the others it is worked out per place.
        await runFix(list, fix && { kind: fix.kind }, "We couldn't fix those. Try again.");
        set({ reviewUi: { ...get().reviewUi, fixing: false, fixes: {} } });
        afterIssuesChanged(0);
      },
      dismissIssue: (issueId) => {
        const index = openIssues().findIndex((i) => i.id === issueId);
        commitReview((d) => ({ ...d, dismissed: [...d.dismissed, issueId] }));
        afterIssuesChanged(index);
      },
      dismissIssuesLike: (issueId) => {
        const list = openIssues();
        const index = list.findIndex((i) => i.id === issueId);
        if (index < 0) return;
        const { type, placeId } = list[index];
        const ids = list.filter((i) => i.type === type && i.placeId === placeId).map((i) => i.id);
        commitReview((d) => ({ ...d, dismissed: [...d.dismissed, ...ids] }));
        // carry on with the first issue that was after this one and is still open
        const next = list.slice(index + 1).find((i) => !ids.includes(i.id));
        afterIssuesChanged(next ? openIssues().findIndex((i) => i.id === next.id) : 0);
      },
      startEdit: (documentId, placeId) =>
        set({ reviewUi: { ...get().reviewUi, editing: { documentId, placeId } } }),
      stopEdit: () => {
        set({ reviewUi: { ...get().reviewUi, editing: null } });
        flushPending();
      },
      editValue: (documentId, placeId, value) => {
        lastEdit = { documentId, placeId };
        const index = openIssues().findIndex((i) => i.documentId === documentId && i.placeId === placeId);
        commitReview((d) => {
          const documents = d.documents.map((doc) =>
            doc.id === documentId ? { ...doc, values: { ...doc.values, [placeId]: value } } : doc
          );
          // A value typed by hand resolves the missing / duplicate issue on it.
          const issues = d.issues.filter(
            (i) =>
              !(i.documentId === documentId && i.placeId === placeId && (i.type === "missing" || i.type === "duplicate"))
          );
          return { ...d, documents, issues };
        });
        if (index >= 0) afterIssuesChanged(index);
      },
      styleValue: (documentId, placeId, patch) => {
        commitReview((d) => ({
          ...d,
          documents: d.documents.map((doc) =>
            doc.id === documentId
              ? { ...doc, styles: { ...doc.styles, [placeId]: { ...doc.styles[placeId], ...patch } } }
              : doc
          ),
        }), { batch: true });
      },
      openAi: () => set({ reviewUi: { ...get().reviewUi, panel: "ai", issueCard: false } }),
      closeAi: () => set({ reviewUi: { ...get().reviewUi, panel: null } }),
      setApplyTo: (applyTo) => set({ reviewUi: { ...get().reviewUi, ai: { ...get().reviewUi.ai, applyTo } } }),
      setChosenPages: (chosenPages) =>
        set({ reviewUi: { ...get().reviewUi, ai: { ...get().reviewUi.ai, chosenPages } } }),
      sendAi: async (text) => {
        const t = get().template;
        if (!text.trim() || t.status !== "ready") return;
        const ui = get().reviewUi;
        // "Apply to" is only offered under a question from the AI; any other message goes to every page.
        const last = ui.ai.messages[ui.ai.messages.length - 1];
        const applyTo: ApplyTo = last?.role === "ai" && last.kind === "clarify" ? ui.ai.applyTo : "all";
        const pageIdx = pagesFor(applyTo);
        if (applyTo === "choose" && !pageIdx.length) {
          // No pages chosen: nothing to change (the server would take that as every page).
          const ask: AiMessage = { id: nextId("m"), role: "ai", kind: "done", text: "Tell me which pages first, for example 1-3, 7.", undoable: false };
          set({ reviewUi: { ...ui, ai: { ...ui.ai, messages: [...ui.ai.messages, { id: nextId("m"), role: "user", text }, ask] } } });
          return;
        }
        const pending: AiMessage = { id: nextId("m"), role: "ai", kind: "thinking" };
        const messages = [...ui.ai.messages, { id: nextId("m"), role: "user", text } as AiMessage, pending];
        set({ reviewUi: { ...ui, ai: { ...ui.ai, messages, busy: true } } });
        const r0 = get().review;
        const pages0 = r0.status === "ready" ? buildPages(r0.documents) : [];
        const documentIds = [...new Set(pageIdx.map((i) => pages0[i]?.documentId).filter((x): x is string => !!x))];
        let reply: AiReply;
        try {
          reply = await backend.askAi(text, { applyTo, pageCount: pageIdx.length, template: t.data, documentIds });
        } catch {
          reply = { kind: "done", text: "Something went wrong and nothing was changed. Try again." };
        }
        const after = get().reviewUi;
        let answer: AiMessage;
        if (sync && reply.kind === "done") {
          // The server applied the AI's edits; take its state as one undo step.
          let changed = false;
          try {
            const truth = await sync.fetchReview();
            const cur = get().review;
            if (cur.status === "ready") {
              changed =
                !same(cur.globalStyles, truth.globalStyles) ||
                !same(cur.labels, truth.labels) ||
                !same(cur.documents.map((d) => [d.values, d.styles]), truth.documents.map((d) => [d.values, d.styles]));
              if (changed) {
                commitReview(
                  (d) => ({ ...d, documents: truth.documents, issues: truth.issues, globalStyles: truth.globalStyles, labels: truth.labels, pdfUrls: truth.pdfUrls }),
                  { persist: false }
                );
              } else mergeRender(truth);
            }
          } catch {
            /* keep the current pages */
          }
          answer = { id: pending.id, role: "ai", kind: "done", text: reply.text, undoable: changed };
        } else if (reply.kind === "clarify") {
          answer = { id: pending.id, role: "ai", kind: "clarify", text: reply.text, options: reply.options ?? [] };
        } else {
          const changes = !!(reply.styles || reply.labels);
          if (changes) {
            const r = get().review;
            if (r.status === "ready") {
              const pages = buildPages(r.documents);
              const docIds = new Set(pageIdx.map((i) => pages[i]?.documentId));
              commitReview((d) => {
                if (applyTo === "all") {
                  const globalStyles = { ...d.globalStyles };
                  for (const [k, v] of Object.entries(reply.styles ?? {})) globalStyles[k] = { ...globalStyles[k], ...v };
                  return { ...d, globalStyles, labels: { ...d.labels, ...reply.labels } };
                }
                return {
                  ...d,
                  labels: { ...d.labels, ...reply.labels },
                  documents: d.documents.map((doc) => {
                    if (!docIds.has(doc.id)) return doc;
                    const styles = { ...doc.styles };
                    for (const [k, v] of Object.entries(reply.styles ?? {})) styles[k] = { ...styles[k], ...v };
                    return { ...doc, styles };
                  }),
                };
              });
            }
          }
          answer = { id: pending.id, role: "ai", kind: "done", text: reply.text, undoable: changes };
        }
        set({
          reviewUi: {
            ...after,
            // the next question starts from "All pages" again
            ai: { ...after.ai, applyTo: "all", chosenPages: "", busy: false, messages: after.ai.messages.map((m) => (m.id === pending.id ? answer : m)) },
          },
        });
      },
      saveDraft: async () => {
        flushPending();
        retrySave();
        const t0 = Date.now();
        while (get().sync.saving > 0 && Date.now() - t0 < 30_000) await new Promise((r) => setTimeout(r, 150));
        return get().sync.saving === 0 && !get().sync.failed;
      },
      flushSaves: () => {
        flushPending();
        if (unsavedBase) retrySave();
      },
      hasUnsavedChanges: () => !!pendingBase || !!unsavedBase || get().sync.saving > 0,
      undo: () => {
        flushPending();
        const { history, review } = get();
        if (review.status !== "ready" || !history.past.length) return;
        const { status: _s, ...cur } = review;
        void _s;
        const prev = { ...history.past[history.past.length - 1], pdfUrls: cur.pdfUrls };
        set({
          review: { status: "ready", ...prev },
          history: { past: history.past.slice(0, -1), future: [cur, ...history.future] },
        });
        settleActiveIssue();
        persistReview(cur, prev);
      },
      redo: () => {
        flushPending();
        const { history, review } = get();
        if (review.status !== "ready" || !history.future.length) return;
        const { status: _s, ...cur } = review;
        void _s;
        const [first, ...rest] = history.future;
        const next = { ...first, pdfUrls: cur.pdfUrls };
        set({ review: { status: "ready", ...next }, history: { past: [...history.past, cur], future: rest } });
        settleActiveIssue();
        persistReview(cur, next);
      },

      /* ---------------------------- Step 5 ---------------------------- */
      openExport: () => {
        const s = get().spreadsheet;
        // Start on the option the dialog shows first, so what's sent is what's shown.
        const nameBy = s.status === "ready" ? (namingOptions(s.data.columns)[0]?.ids ?? []) : [];
        set({ exportFlow: { status: "pick", format: "pdf", fileName: exportBaseName(get()), nameBy } });
      },
      setExport: (patch) => {
        const e = get().exportFlow;
        if (e.status === "pick") set({ exportFlow: { ...e, ...patch } });
      },
      startExport: async () => {
        const e = get().exportFlow;
        if (e.status !== "pick") return;
        lastExport = { format: e.format, fileName: e.fileName, nameBy: e.nameBy };
        const c = controller("export");
        set({ exportFlow: { status: "making", format: e.format, fileName: e.fileName, progress: 0 } });
        try {
          const res = await backend.exportDocuments(
            { format: e.format, fileName: e.fileName, nameBy: e.nameBy },
            {
              signal: c.signal,
              onProgress: (progress) => {
                const cur = get().exportFlow;
                if (cur.status === "making") set({ exportFlow: { ...cur, progress } });
              },
            }
          );
          lastResult = res;
          if (e.format === "print") {
            set({ exportFlow: { status: "closed" } });
            if (!res.printed && typeof window !== "undefined") window.print();
            return;
          }
          set({ exportFlow: { status: "done", format: e.format, fileName: res.fileName } });
        } catch (err) {
          if (err instanceof ExportLimitError) set({ exportFlow: { status: "limit", format: e.format, limit: err.limit } });
          else if (steppedBack(err)) set({ exportFlow: { status: "closed" } });
          else if (!isAbort(err)) set({ exportFlow: { status: "failed", format: e.format, fileName: e.fileName, nameBy: e.nameBy } });
        }
      },
      exportAgain: async () => {
        if (sync && lastResult?.downloadUrl) {
          sync.downloadAgain(lastResult);
          return;
        }
        if (!lastExport) return;
        set({ exportFlow: { status: "pick", ...lastExport } });
        await get().startExport();
      },
      retryExport: async () => {
        const e = get().exportFlow;
        if (e.status !== "failed") return;
        set({ exportFlow: { status: "pick", format: e.format, fileName: e.fileName, nameBy: e.nameBy } });
        await get().startExport();
      },
      askLeaveExport: (on) => {
        const e = get().exportFlow;
        if (e.status === "making") set({ exportFlow: { ...e, askLeave: on } });
      },
      closeExport: () => {
        abort("export");
        set({ exportFlow: { status: "closed" } });
      },
    };
  });
}

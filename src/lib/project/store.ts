import { createStore, type StoreApi } from "zustand/vanilla";
import type { DocfitBackend } from "./backend";
import { buildPages, firstPageOf } from "./derive";
import { checkSpreadsheetFile, checkTemplateFile, toFileMeta } from "./files";
import type {
  AiMessage,
  ApplyTo,
  ExportFormat,
  FileMeta,
  FilledDocument,
  Issue,
  IssueType,
  JoinSeparator,
  Match,
  MatchSource,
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
  | { status: "problem"; problem: SpreadsheetProblem; file: FileMeta };

export type TemplateSlot =
  | { status: "empty" }
  | { status: "reading"; file: FileMeta; stage: number; fraction: number }
  | { status: "ready"; data: Template }
  | { status: "problem"; problem: TemplateProblem; file: FileMeta };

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
}

export type ReviewSlot =
  | { status: "idle" }
  | { status: "preparing"; ready: number; total: number; notify: boolean }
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
  panel: "ai" | null;
  ai: { messages: AiMessage[]; applyTo: ApplyTo; chosenPages: string; busy: boolean };
  editing: { documentId: string; placeId: string } | null;
}

export type ExportSlot =
  | { status: "closed" }
  | { status: "pick"; format: ExportFormat; fileName: string; nameBy: string[] }
  | { status: "making"; format: ExportFormat; fileName: string; progress: number }
  | { status: "done"; format: ExportFormat; fileName: string };

export type DialogState =
  | { kind: "replace"; target: "spreadsheet" | "template" }
  | { kind: "remove"; target: "spreadsheet" | "template" }
  | { kind: "headerRow" }
  | { kind: "join"; placeId: string }
  | { kind: "continueMatch" }
  | { kind: "leaveReview"; href: string }
  | null;

export interface ProjectState {
  project: ProjectSummary;
  user: User | null;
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
}

export const DEFAULT_REVIEW_UI: ReviewUi = {
  page: 0,
  zoom: 80,
  activeIssueId: null,
  issueCard: true,
  fixing: false,
  panel: null,
  ai: { messages: [], applyTo: "all", chosenPages: "", busy: false },
  editing: null,
};

export function initialProjectState(project: ProjectSummary): ProjectState {
  return {
    project,
    user: null,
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
  };
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export interface ProjectActions {
  signIn(): void;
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
  toggleNotify(): void;
  goToPage(page: number): void;
  setZoom(zoom: number): void;
  goToIssue(direction: 1 | -1): void;
  openIssue(issueId: string): void;
  closeIssueCard(): void;
  fixIssue(issueId: string): Promise<void>;
  fixAllOfType(type: IssueType): Promise<void>;
  dismissIssue(issueId: string): void;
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

  // Step 5
  openExport(): void;
  setExport(patch: Partial<{ format: ExportFormat; fileName: string; nameBy: string[] }>): void;
  startExport(): Promise<void>;
  /** "Download again" after an export finished. */
  exportAgain(): Promise<void>;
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
  const isAbort = (e: unknown) => e instanceof Error && e.name === "AbortError";

  return createStore<ProjectState & ProjectActions>()((set, get) => {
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

    const readSpreadsheetFile = async (input: File | FileMeta) => {
      const file = toFileMeta(input);
      resetDownstream();
      const c = controller("sheet");
      set({ spreadsheet: { status: "reading", file, stage: 0, fraction: 0 } });
      try {
        const res = await backend.readSpreadsheet(input, {
          signal: c.signal,
          onProgress: ({ stage, fraction }) => set({ spreadsheet: { status: "reading", file, stage, fraction } }),
        });
        if (res.kind === "ok") {
          set({ spreadsheet: { status: "ready", data: res.spreadsheet } });
          if (get().project.name === "Untitled project") {
            set({ project: { ...get().project, name: humanizeFileName(file.name) } });
          }
        } else if (res.kind === "pickSheet") {
          set({ spreadsheet: { status: "pickSheet", file, sheets: res.sheets, selectedId: res.suggestedSheetId } });
        } else {
          set({ spreadsheet: { status: "problem", problem: res.problem, file } });
        }
      } catch (e) {
        if (!isAbort(e)) set({ spreadsheet: { status: "problem", problem: "readFailed", file } });
      }
    };

    const readTemplateFile = async (input: File | FileMeta) => {
      const file = toFileMeta(input);
      resetDownstream();
      const c = controller("template");
      set({ template: { status: "reading", file, stage: 0, fraction: 0 } });
      try {
        const res = await backend.readTemplate(input, {
          signal: c.signal,
          onProgress: ({ stage, fraction }) => set({ template: { status: "reading", file, stage, fraction } }),
        });
        if (res.kind === "ok") set({ template: { status: "ready", data: res.template } });
        else set({ template: { status: "problem", problem: res.problem, file } });
      } catch (e) {
        if (!isAbort(e)) set({ template: { status: "problem", problem: "readFailed", file } });
      }
    };

    /** Update the ready review data, recording an undo step. */
    const commitReview = (fn: (r: ReviewData) => ReviewData) => {
      const r = get().review;
      if (r.status !== "ready") return;
      const { status: _s, ...data } = r;
      void _s;
      const next = fn(data);
      set({
        review: { status: "ready", ...next },
        history: { past: [...get().history.past.slice(-30), data], future: [] },
      });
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

      signIn: () => set({ user: { name: "Sneha Kulkarni", initials: "SK" } }),
      openDialog: (dialog) => set({ dialog }),
      closeDialog: () => set({ dialog: null }),
      showToast: (toast) => set({ toast }),

      /* ---------------------------- Step 1 ---------------------------- */
      uploadSpreadsheet: (input) => {
        const file = toFileMeta(input);
        set({ dialog: null });
        const problem = checkSpreadsheetFile(file);
        if (problem) {
          set({ spreadsheet: { status: "problem", problem, file } });
          return;
        }
        void readSpreadsheetFile(input);
      },
      cancelSpreadsheet: () => {
        abort("sheet");
        set({ spreadsheet: { status: "empty" } });
      },
      resetSpreadsheet: () => {
        abort("sheet");
        set({ spreadsheet: { status: "empty" } });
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
        set({ spreadsheet: { status: "reading", file, stage: 0, fraction: 0 } });
        backend
          .readSheet(file, sheet, {
            signal: c.signal,
            onProgress: ({ stage, fraction }) => set({ spreadsheet: { status: "reading", file, stage, fraction } }),
          })
          .then((data) => set({ spreadsheet: { status: "ready", data } }))
          .catch((e) => {
            if (!isAbort(e)) set({ spreadsheet: { status: "problem", problem: "readFailed", file } });
          });
      },
      setHeaderRow: async (row) => {
        const s = get().spreadsheet;
        if (s.status !== "ready") return;
        set({ dialog: null });
        if (row === s.data.headerRow) return;
        const data = await backend.setHeaderRow(s.data, row);
        resetDownstream();
        set({ spreadsheet: { status: "ready", data } });
      },
      removeSpreadsheet: () => {
        abort("sheet");
        resetDownstream();
        set({ spreadsheet: { status: "empty" }, dialog: null });
      },
      keepAsTemplate: () => {
        const s = get().spreadsheet;
        if (s.status !== "problem") return;
        const file = s.file;
        set({ spreadsheet: { status: "empty" }, toast: `We'll use ${file.name} as your template in step 2.` });
        void readTemplateFile(file);
      },
      trySample: () => {
        void readSpreadsheetFile({ name: "Class10_Students.xlsx", size: 48 * 1024, ext: "xlsx" });
        void readTemplateFile({ name: "Hall_ticket_template.docx", size: 36 * 1024, ext: "docx" });
        set({ project: { ...get().project, name: "Class 10 hall tickets" } });
      },

      /* ---------------------------- Step 2 ---------------------------- */
      uploadTemplate: (input) => {
        const file = toFileMeta(input);
        set({ dialog: null });
        const problem = checkTemplateFile(file);
        if (problem) {
          set({ template: { status: "problem", problem, file } });
          return;
        }
        void readTemplateFile(input);
      },
      cancelTemplate: () => {
        abort("template");
        set({ template: { status: "empty" } });
      },
      resetTemplate: () => {
        abort("template");
        set({ template: { status: "empty" } });
      },
      removeTemplate: () => {
        abort("template");
        resetDownstream();
        set({ template: { status: "empty" }, dialog: null });
      },
      keepAsSpreadsheet: () => {
        const t = get().template;
        if (t.status !== "problem") return;
        const file = t.file;
        set({ template: { status: "empty" } });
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
      },
      deleteMatch: (placeId) => {
        const m = get().match;
        if (m.status !== "review") return;
        set({
          match: { status: "review", matches: m.matches.filter((x) => x.placeId !== placeId) },
          review: { status: "idle" },
        });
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
      },
      requestContinue: () => {
        const m = get().match;
        const t = get().template;
        if (m.status !== "review" || t.status !== "ready") return false;
        const needsConfirm =
          m.matches.some((x) => x.unsure || x.source.kind === "none") || m.matches.length < t.data.places.length;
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
        const c = controller("prepare");
        const total = s.data.rows.length;
        set({ review: { status: "preparing", ready: 0, total, notify: false }, reviewUi: DEFAULT_REVIEW_UI, history: { past: [], future: [] } });
        backend
          .prepareDocuments(
            { spreadsheet: s.data, template: t.data, matches: m.matches },
            {
              signal: c.signal,
              onProgress: (ready) => {
                const r = get().review;
                set({ review: { status: "preparing", ready, total, notify: r.status === "preparing" ? r.notify : false } });
              },
            }
          )
          .then(({ documents, issues }) => {
            set({
              review: { status: "ready", documents, issues, globalStyles: {}, labels: {}, dismissed: [] },
              reviewUi: { ...DEFAULT_REVIEW_UI, activeIssueId: issues[0]?.id ?? null },
            });
            showIssue(issues[0]);
          })
          .catch((e) => {
            if (!isAbort(e)) set({ review: { status: "failed" } });
          });
      },
      cancelPreparing: () => {
        abort("prepare");
        set({ review: { status: "idle" } });
      },
      toggleNotify: () => {
        const r = get().review;
        if (r.status === "preparing") set({ review: { ...r, notify: !r.notify } });
      },
      goToPage: (page) => {
        const r = get().review;
        if (r.status !== "ready") return;
        const total = buildPages(r.documents).length;
        const p = Math.max(0, Math.min(total - 1, page));
        set({ reviewUi: { ...get().reviewUi, page: p, editing: null } });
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
      fixIssue: async (issueId) => {
        const r = get().review;
        if (r.status !== "ready") return;
        const issue = r.issues.find((i) => i.id === issueId);
        if (!issue) return;
        const index = openIssues().findIndex((i) => i.id === issueId);
        set({ reviewUi: { ...get().reviewUi, fixing: true } });
        const res = await backend.fixIssues([issue], { documents: r.documents, issues: r.issues });
        commitReview((d) => ({ ...d, documents: res.documents, issues: res.issues }));
        set({ reviewUi: { ...get().reviewUi, fixing: false } });
        afterIssuesChanged(index);
      },
      fixAllOfType: async (type) => {
        const r = get().review;
        if (r.status !== "ready") return;
        const list = openIssues().filter((i) => i.type === type);
        set({ reviewUi: { ...get().reviewUi, fixing: true } });
        const res = await backend.fixIssues(list, { documents: r.documents, issues: r.issues });
        commitReview((d) => ({ ...d, documents: res.documents, issues: res.issues }));
        set({ reviewUi: { ...get().reviewUi, fixing: false } });
        afterIssuesChanged(0);
      },
      dismissIssue: (issueId) => {
        const index = openIssues().findIndex((i) => i.id === issueId);
        commitReview((d) => ({ ...d, dismissed: [...d.dismissed, issueId] }));
        afterIssuesChanged(index);
      },
      startEdit: (documentId, placeId) =>
        set({ reviewUi: { ...get().reviewUi, editing: { documentId, placeId } } }),
      stopEdit: () => set({ reviewUi: { ...get().reviewUi, editing: null } }),
      editValue: (documentId, placeId, value) => {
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
        }));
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
        const pending: AiMessage = { id: nextId("m"), role: "ai", kind: "thinking" };
        const messages = [...ui.ai.messages, { id: nextId("m"), role: "user", text } as AiMessage, pending];
        set({ reviewUi: { ...ui, ai: { ...ui.ai, messages, busy: true } } });
        const pageIdx = pagesFor(ui.ai.applyTo);
        const reply = await backend.askAi(text, { applyTo: ui.ai.applyTo, pageCount: pageIdx.length, template: t.data });
        const after = get().reviewUi;
        let answer: AiMessage;
        if (reply.kind === "clarify") {
          answer = { id: pending.id, role: "ai", kind: "clarify", text: reply.text, options: reply.options ?? [] };
        } else {
          const changes = !!(reply.styles || reply.labels);
          if (changes) {
            const r = get().review;
            if (r.status === "ready") {
              const pages = buildPages(r.documents);
              const docIds = new Set(pageIdx.map((i) => pages[i]?.documentId));
              commitReview((d) => {
                if (ui.ai.applyTo === "all") {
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
            ai: { ...after.ai, busy: false, messages: after.ai.messages.map((m) => (m.id === pending.id ? answer : m)) },
          },
        });
      },
      undo: () => {
        const { history, review } = get();
        if (review.status !== "ready" || !history.past.length) return;
        const { status: _s, ...cur } = review;
        void _s;
        const prev = history.past[history.past.length - 1];
        set({
          review: { status: "ready", ...prev },
          history: { past: history.past.slice(0, -1), future: [cur, ...history.future] },
        });
      },
      redo: () => {
        const { history, review } = get();
        if (review.status !== "ready" || !history.future.length) return;
        const { status: _s, ...cur } = review;
        void _s;
        const [next, ...rest] = history.future;
        set({ review: { status: "ready", ...next }, history: { past: [...history.past, cur], future: rest } });
      },

      /* ---------------------------- Step 5 ---------------------------- */
      openExport: () => {
        const s = get().spreadsheet;
        const nameBy = s.status === "ready" ? ["roll", "first", "last"].filter((id) => s.data.columns.some((c) => c.id === id)) : [];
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
          if (e.format === "print") {
            set({ exportFlow: { status: "closed" } });
            if (typeof window !== "undefined") window.print();
            return;
          }
          set({ exportFlow: { status: "done", format: e.format, fileName: res.fileName } });
        } catch (err) {
          if (!isAbort(err)) set({ exportFlow: { status: "closed" } });
        }
      },
      exportAgain: async () => {
        if (!lastExport) return;
        set({ exportFlow: { status: "pick", ...lastExport } });
        await get().startExport();
      },
      closeExport: () => {
        abort("export");
        set({ exportFlow: { status: "closed" } });
      },
    };
  });
}

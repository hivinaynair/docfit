/*
 * Fixtures for the /states gallery: every screen and edge case of the flow,
 * built from the same mock data the app uses.
 */
import { DEFAULT_REVIEW_UI, initialProjectState, type ProjectState } from "@/lib/project/store";
import type {
  AiMessage,
  FileMeta,
  Match,
  SpreadsheetProblem,
  StepId,
  TemplateProblem,
} from "@/lib/project/types";
import { autoMatches, fillDocuments, findIssues, mockFixes } from "./backend";
import { MOCK_SHEETS, SAMPLE_SPREADSHEET_FILE, classSpreadsheet } from "./spreadsheet";
import { hallTicketTemplate } from "./template";

export interface StateFixture {
  id: string;
  group: string;
  title: string;
  step: StepId;
  state: () => ProjectState;
}

const PROJECT = { id: "gallery", name: "Class 10 hall tickets" };
/** Everyone is signed in (Google); the gallery shows a fixed teacher. */
export const GALLERY_USER = { name: "Sneha Kulkarni", initials: "SK", email: "sneha.kulkarni@example.com" };
const TEMPLATE_FILE: FileMeta = { name: "Hall_ticket_template.docx", size: 36 * 1024, ext: "docx" };
/** Fixed so the gallery renders the same every time. */
const EXPORT_NAME = "Class 10 hall tickets 3 Dec 2026";

const sheet = () => classSpreadsheet(SAMPLE_SPREADSHEET_FILE);
const template = () => hallTicketTemplate(TEMPLATE_FILE);

function base(patch: Partial<ProjectState> = {}): ProjectState {
  return { ...initialProjectState(PROJECT), user: GALLERY_USER, ...patch };
}

function withFiles(patch: Partial<ProjectState> = {}): ProjectState {
  return base({
    spreadsheet: { status: "ready", data: sheet() },
    template: { status: "ready", data: template() },
    ...patch,
  });
}

function withMatches(matches: Match[] = autoMatches(template()), patch: Partial<ProjectState> = {}): ProjectState {
  return withFiles({ match: { status: "review", matches }, ...patch });
}

/** All matches checked: Std confirmed, Class teacher filled with the same text. */
function doneMatches(): Match[] {
  return autoMatches(template()).map((m) =>
    m.placeId === "std"
      ? { ...m, unsure: false }
      : m.placeId === "teacher"
        ? { ...m, source: { kind: "text", text: "Mrs. S. Deshpande" } }
        : m
  );
}

function prepared(matches = doneMatches()) {
  const s = sheet();
  const t = template();
  return findIssues(fillDocuments(s, t, matches), t, matches);
}

function reviewState(opts: {
  issueIndex?: number;
  allGood?: boolean;
  ui?: Partial<ProjectState["reviewUi"]>;
  patch?: Partial<ProjectState>;
  globalName?: boolean;
  /** The active issue's suggested fixes: already there, or still on the way. Left out, the card loads them. */
  fixes?: "loaded" | "loading";
} = {}): ProjectState {
  const matches = doneMatches();
  const { documents, issues } = prepared(matches);
  const docs = opts.allGood ? documents.map((d) => ({ ...d, pageCount: 1 })) : documents;
  const list = opts.allGood ? [] : issues;
  const active = list[opts.issueIndex ?? 0];
  const page = active ? docs.slice(0, docs.findIndex((d) => d.id === active.documentId)).reduce((n, d) => n + d.pageCount, 0) : 0;
  return withMatches(matches, {
    review: {
      status: "ready",
      documents: opts.allGood
        ? docs.map((d) => ({ ...d, styles: { centre: { fit: true } } }))
        : docs,
      issues: list,
      globalStyles: opts.globalName ? { name: { bold: true } } : {},
      labels: {},
      dismissed: [],
    },
    reviewUi: {
      ...DEFAULT_REVIEW_UI,
      activeIssueId: active?.id ?? null,
      page,
      fixes: active && opts.fixes ? { [active.id]: opts.fixes === "loading" ? "loading" : mockFixes(active, docs) } : {},
      ...opts.ui,
    },
    ...opts.patch,
  });
}

function issueIndexOf(type: string): number {
  return prepared().issues.findIndex((i) => i.type === type);
}

/** The missing detail of the usual review state, also missing from `more` other documents. */
function missingInMany(more: number): ProjectState {
  const s = reviewState({ issueIndex: issueIndexOf("missing") });
  const r = s.review;
  if (r.status !== "ready") return s;
  const first = r.issues.find((i) => i.type === "missing");
  if (!first) return s;
  const ids = new Set(r.documents.filter((d) => d.id !== first.documentId).slice(0, more).map((d) => d.id));
  return {
    ...s,
    review: {
      ...r,
      documents: r.documents.map((d) => (ids.has(d.id) ? { ...d, values: { ...d.values, [first.placeId]: "" } } : d)),
      issues: [...r.issues, ...[...ids].map((id) => ({ id: `missing-${id}-${first.placeId}`, type: "missing" as const, documentId: id, placeId: first.placeId }))],
    },
  };
}

const sheetProblem = (problem: SpreadsheetProblem, file: FileMeta): StateFixture["state"] => () =>
  base({ spreadsheet: { status: "problem", problem, file } });
const templateProblem = (problem: TemplateProblem, file: FileMeta): StateFixture["state"] => () =>
  base({ spreadsheet: { status: "ready", data: sheet() }, template: { status: "problem", problem, file } });

const f = (name: string, size: number): FileMeta => ({ name, size, ext: name.split(".").pop()!.toLowerCase() });

const msg = (m: AiMessage[]) => m;

export const STATE_FIXTURES: StateFixture[] = [
  /* --------------------------- Upload spreadsheet --------------------------- */
  { id: "spreadsheet-empty", group: "Upload spreadsheet", title: "Empty (first file: sample offered)", step: "spreadsheet", state: () => base({ project: { id: "gallery", name: "Untitled project" }, firstFile: true }) },
  { id: "spreadsheet-empty-returning", group: "Upload spreadsheet", title: "Empty (not the first file)", step: "spreadsheet", state: () => base({ project: { id: "gallery", name: "Untitled project" } }) },
  {
    id: "spreadsheet-reading",
    group: "Upload spreadsheet",
    title: "Reading",
    step: "spreadsheet",
    state: () => base({ spreadsheet: { status: "reading", file: SAMPLE_SPREADSHEET_FILE, stage: 2, fraction: 0.6 } }),
  },
  {
    id: "spreadsheet-pick-sheet",
    group: "Upload spreadsheet",
    title: "Pick a sheet",
    step: "spreadsheet",
    state: () =>
      base({ spreadsheet: { status: "pickSheet", file: f("Class10_sheets.xlsx", 61 * 1024), sheets: MOCK_SHEETS, selectedId: MOCK_SHEETS[0].id } }),
  },
  { id: "spreadsheet-ready", group: "Upload spreadsheet", title: "Ready", step: "spreadsheet", state: () => base({ spreadsheet: { status: "ready", data: sheet() } }) },
  {
    id: "spreadsheet-details-above",
    group: "Upload spreadsheet",
    title: "Ready: details above the table",
    step: "spreadsheet",
    state: () => {
      const s = sheet();
      const fixed = [
        { id: "B1", name: "Pay Month", value: "Nov 2026" },
        { id: "B2", name: "Working Days", value: "30" },
      ];
      return base({
        spreadsheet: {
          status: "ready",
          data: {
            ...s,
            headerRow: 4,
            columns: [...s.columns, ...fixed.map((f) => ({ id: f.id, name: f.name, fixed: true }))],
            rows: s.rows.map((r) => ({ ...r, ...Object.fromEntries(fixed.map((f) => [f.id, f.value])) })),
          },
        },
      });
    },
  },
  {
    id: "spreadsheet-skipped-rows",
    group: "Upload spreadsheet",
    title: "Ready: hidden and total rows skipped",
    step: "spreadsheet",
    state: () =>
      base({
        spreadsheet: {
          status: "ready",
          data: {
            ...sheet(),
            skippedRows: [
              { row: 9, reason: "hidden" },
              { row: 10, reason: "hidden" },
              { row: 21, reason: "hidden" },
              { row: 46, reason: "total" },
            ],
          },
        },
      }),
  },
  {
    id: "spreadsheet-header-row",
    group: "Upload spreadsheet",
    title: "Header row dialog",
    step: "spreadsheet",
    state: () => base({ spreadsheet: { status: "ready", data: sheet() }, dialog: { kind: "headerRow" } }),
  },
  {
    id: "spreadsheet-replace",
    group: "Upload spreadsheet",
    title: "Replace (matches will reset)",
    step: "spreadsheet",
    state: () => withMatches(undefined, { dialog: { kind: "replace", target: "spreadsheet" } }),
  },
  { id: "spreadsheet-too-large", group: "Upload spreadsheet", title: "Error: too large", step: "spreadsheet", state: sheetProblem("tooLarge", f("All_students_2026.xlsx", 14.2 * 1024 * 1024)) },
  { id: "spreadsheet-locked", group: "Upload spreadsheet", title: "Error: password-protected", step: "spreadsheet", state: sheetProblem("locked", f("Class10_locked.xlsx", 52 * 1024)) },
  { id: "spreadsheet-read-failed", group: "Upload spreadsheet", title: "Error: couldn't read", step: "spreadsheet", state: sheetProblem("readFailed", f("Class10_Students.xlsx", 48 * 1024)) },
  { id: "spreadsheet-server-failed", group: "Upload spreadsheet", title: "Error: failed on our side", step: "spreadsheet", state: sheetProblem("serverFailed", f("Class10_Students.xlsx", 48 * 1024)) },
  { id: "spreadsheet-empty-sheet", group: "Upload spreadsheet", title: "Error: empty sheet", step: "spreadsheet", state: sheetProblem("empty", f("Class10_empty.xlsx", 9 * 1024)) },
  { id: "spreadsheet-looks-like-template", group: "Upload spreadsheet", title: "Error: looks like a template", step: "spreadsheet", state: sheetProblem("looksLikeTemplate", f("Hall_ticket_template.docx", 36 * 1024)) },
  { id: "spreadsheet-wrong-type", group: "Upload spreadsheet", title: "Error: wrong file type", step: "spreadsheet", state: sheetProblem("wrongType", f("Class photo.jpg", 2.1 * 1024 * 1024)) },

  /* ---------------------------- Upload template ---------------------------- */
  { id: "template-empty", group: "Upload template", title: "Empty", step: "template", state: () => base({ spreadsheet: { status: "ready", data: sheet() } }) },
  {
    id: "template-reading",
    group: "Upload template",
    title: "Reading",
    step: "template",
    state: () => base({ spreadsheet: { status: "ready", data: sheet() }, template: { status: "reading", file: TEMPLATE_FILE, stage: 2, fraction: 0.55 } }),
  },
  { id: "template-ready", group: "Upload template", title: "Ready", step: "template", state: () => withFiles() },
  {
    id: "template-check",
    group: "Upload template",
    title: "Ready: may have missed fields",
    step: "template",
    state: () => withFiles({ template: { status: "ready", data: { ...template(), check: { missed: ["Blood Group", "Bus Route"], unsure: ["Exam Centre"] } } } }),
  },
  {
    id: "template-no-places",
    group: "Upload template",
    title: "No places found",
    step: "template",
    state: () => withFiles({ template: { status: "ready", data: { ...template(), file: f("Plain_letter.docx", 22 * 1024), places: [] } } }),
  },
  { id: "template-replace", group: "Upload template", title: "Replace (matches will reset)", step: "template", state: () => withMatches(undefined, { dialog: { kind: "replace", target: "template" } }) },
  { id: "template-too-large", group: "Upload template", title: "Error: too large", step: "template", state: templateProblem("tooLarge", f("Hall_ticket_with_logos.docx", 12.4 * 1024 * 1024)) },
  { id: "template-locked", group: "Upload template", title: "Error: password-protected", step: "template", state: templateProblem("locked", f("Hall_ticket_locked.docx", 38 * 1024)) },
  { id: "template-read-failed", group: "Upload template", title: "Error: couldn't read", step: "template", state: templateProblem("readFailed", f("Hall_ticket_template.docx", 36 * 1024)) },
  { id: "template-server-failed", group: "Upload template", title: "Error: failed on our side", step: "template", state: templateProblem("serverFailed", f("Hall_ticket_template.docx", 36 * 1024)) },
  { id: "template-looks-like-spreadsheet", group: "Upload template", title: "Error: looks like a spreadsheet", step: "template", state: templateProblem("looksLikeSpreadsheet", f("Class10_Students.xlsx", 48 * 1024)) },
  { id: "template-scan", group: "Upload template", title: "Error: scan or photo", step: "template", state: templateProblem("scan", f("Hall_ticket_scan.png", 1.8 * 1024 * 1024)) },
  { id: "template-wrong-type-pages", group: "Upload template", title: "Error: Pages file", step: "template", state: templateProblem("wrongType", f("Hall_ticket_template.pages", 120 * 1024)) },

  /* --------------------------------- Match --------------------------------- */
  {
    id: "match-matching",
    group: "Match",
    title: "Matching",
    step: "match",
    state: () => {
      const s = sheet();
      const row = s.rows[0];
      return withFiles({
        match: {
          status: "matching",
          done: 5,
          total: 9,
          preview: {
            name: `${row.first} ${row.last}`,
            hallTicket: row.hallTicket,
            roll: row.roll,
            std: row.class,
            div: row.division,
          },
        },
      });
    },
  },
  { id: "match-review", group: "Match", title: "Review matches", step: "match", state: () => withMatches() },
  { id: "match-picker", group: "Match", title: "Column picker", step: "match", state: () => withMatches(undefined, { matchUi: { pickerFor: "std", sameTextFor: null, addOpen: false } }) },
  { id: "match-same-text", group: "Match", title: "Same text on every copy", step: "match", state: () => withMatches(undefined, { matchUi: { pickerFor: null, sameTextFor: "teacher", addOpen: false } }) },
  { id: "match-join", group: "Match", title: "Join columns", step: "match", state: () => withMatches(undefined, { dialog: { kind: "join", placeId: "name" } }) },
  {
    id: "match-add",
    group: "Match",
    title: "Add a match",
    step: "match",
    state: () => withMatches(autoMatches(template()).filter((m) => m.placeId !== "teacher" && m.placeId !== "dob"), { matchUi: { pickerFor: null, sameTextFor: null, addOpen: true } }),
  },
  { id: "match-done", group: "Match", title: "All matched", step: "match", state: () => withMatches(doneMatches()) },
  { id: "match-continue-confirm", group: "Match", title: "Continue with empty places", step: "match", state: () => withMatches(undefined, { dialog: { kind: "continueMatch" } }) },
  { id: "match-failed", group: "Match", title: "Error: matching failed", step: "match", state: () => withFiles({ match: { status: "failed" } }) },

  /* --------------------------------- Review -------------------------------- */
  {
    id: "review-preparing",
    group: "Review",
    title: "Preparing",
    step: "review",
    state: () => withMatches(doneMatches(), { review: { status: "preparing", ready: 16, total: 40 } }),
  },
  { id: "review-failed", group: "Review", title: "Error: couldn't finish", step: "review", state: () => withMatches(doneMatches(), { review: { status: "failed" } }) },
  { id: "review-issues", group: "Review", title: "Issue: text doesn't fit", step: "review", state: () => reviewState({ fixes: "loaded" }) },
  { id: "review-issues-loading", group: "Review", title: "Issue: finding a fix", step: "review", state: () => reviewState({ fixes: "loading" }) },
  {
    id: "review-issues-no-fix",
    group: "Review",
    title: "Issue: no suggested fix",
    step: "review",
    state: () => reviewState({ issueIndex: issueIndexOf("missing"), fixes: "loaded" }),
  },
  { id: "review-extra-page", group: "Review", title: "Issue: runs onto an extra page", step: "review", state: () => reviewState({ issueIndex: issueIndexOf("extraPage") }) },
  { id: "review-missing", group: "Review", title: "Issue: missing value", step: "review", state: () => reviewState({ issueIndex: issueIndexOf("missing") }) },
  { id: "review-missing-many", group: "Review", title: "Issue: missing in many documents", step: "review", state: () => missingInMany(11) },
  { id: "review-duplicate", group: "Review", title: "Issue: duplicate roll number", step: "review", state: () => reviewState({ issueIndex: issueIndexOf("duplicate") }) },
  {
    id: "review-edit",
    group: "Review",
    title: "Edit by hand",
    step: "review",
    state: () => reviewState({ ui: { editing: { documentId: "doc-1", placeId: "centre" } } }),
  },
  { id: "review-ask", group: "Review", title: "Ask AI", step: "review", state: () => reviewState({ ui: { panel: "ai", issueCard: false } }) },
  {
    id: "review-ask-thinking",
    group: "Review",
    title: "Ask AI: thinking",
    step: "review",
    state: () =>
      reviewState({
        ui: {
          panel: "ai",
          issueCard: false,
          ai: { messages: msg([{ id: "u1", role: "user", text: "Make all names bold" }, { id: "a1", role: "ai", kind: "thinking" }]), applyTo: "all", chosenPages: "", busy: true },
        },
      }),
  },
  {
    id: "review-ask-done",
    group: "Review",
    title: "Ask AI: done",
    step: "review",
    state: () =>
      reviewState({
        globalName: true,
        ui: {
          panel: "ai",
          issueCard: false,
          ai: {
            messages: msg([
              { id: "u1", role: "user", text: "Make all names bold" },
              { id: "a1", role: "ai", kind: "done", text: "Names made bold on 43 pages.", undoable: true },
            ]),
            applyTo: "all",
            chosenPages: "",
            busy: false,
          },
        },
        patch: {
          history: {
            past: [
              (() => {
                const { status: _s, ...data } = reviewState().review as Extract<ProjectState["review"], { status: "ready" }>;
                void _s;
                return data;
              })(),
            ],
            future: [],
          },
        },
      }),
  },
  {
    id: "review-ask-clarify",
    group: "Review",
    title: "Ask AI: which one?",
    step: "review",
    state: () =>
      reviewState({
        ui: {
          panel: "ai",
          issueCard: false,
          ai: {
            messages: msg([
              { id: "u1", role: "user", text: "Make the date bigger" },
              { id: "a1", role: "ai", kind: "clarify", text: "Which date do you mean?", options: ["Date of birth", "Exam dates"] },
            ]),
            applyTo: "this",
            chosenPages: "",
            busy: false,
          },
        },
      }),
  },
  {
    id: "review-ask-choose-pages",
    group: "Review",
    title: "Ask AI: choose pages",
    step: "review",
    state: () => reviewState({ ui: { panel: "ai", issueCard: false, ai: { messages: [], applyTo: "choose", chosenPages: "1-5, 8", busy: false } } }),
  },
  { id: "review-all-good", group: "Review", title: "All good", step: "review", state: () => reviewState({ allGood: true }) },
  {
    id: "review-saving",
    group: "Review",
    title: "Saving a change",
    step: "review",
    state: () => reviewState({ patch: { sync: { status: "ready", saving: 1, failed: false } } }),
  },
  {
    id: "review-save-failed",
    group: "Review",
    title: "Error: couldn't save",
    step: "review",
    state: () => reviewState({ patch: { sync: { status: "ready", saving: 0, failed: true } } }),
  },

  /* --------------------------------- Export -------------------------------- */
  {
    id: "export-pick-pdf",
    group: "Export",
    title: "Pick format: PDF",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "pick", format: "pdf", fileName: EXPORT_NAME, nameBy: ["roll", "first", "last"] } } }),
  },
  {
    id: "export-pick-zip",
    group: "Export",
    title: "Pick format: ZIP",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "pick", format: "zip", fileName: EXPORT_NAME, nameBy: ["roll", "first", "last"] } } }),
  },
  {
    id: "export-making",
    group: "Export",
    title: "Making",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "making", format: "pdf", fileName: EXPORT_NAME, progress: 60 } } }),
  },
  {
    id: "export-done",
    group: "Export",
    title: "Done",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "done", format: "zip", fileName: `${EXPORT_NAME}.zip` } } }),
  },
  {
    id: "export-leave",
    group: "Export",
    title: "Leave while making?",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "making", format: "pdf", fileName: EXPORT_NAME, progress: 60, askLeave: true } } }),
  },
  {
    id: "export-failed",
    group: "Export",
    title: "Couldn't make the file",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "failed", format: "pdf", fileName: EXPORT_NAME, nameBy: [] } } }),
  },
  {
    id: "export-limit",
    group: "Export",
    title: "Free exports used up",
    step: "review",
    state: () => reviewState({ allGood: true, patch: { exportFlow: { status: "limit", format: "pdf", limit: 20 } } }),
  },
];

/** Pages outside a project: sign-in and the projects list. */
export const PAGE_VIEWS = [
  { id: "sign-in", title: "Sign in" },
  { id: "sign-in-error", title: "Sign in: Google failed" },
  { id: "projects-list", title: "Projects" },
  { id: "projects-empty", title: "Projects: none yet" },
];

export function getStateFixture(id: string): StateFixture | undefined {
  return STATE_FIXTURES.find((s) => s.id === id);
}

/** Stand-alone renders of the HTML/CSS hall-ticket page mock (A4 portrait). */
export const DOCUMENT_VIEWS = [
  { id: "document-template", title: "Hall ticket: template with places" },
  { id: "document-filled", title: "Hall ticket: filled pages" },
];

import type { CallOptions, DocfitBackend, ReadProgress } from "@/lib/project/backend";
import { resolveValue } from "@/lib/project/derive";
import { toFileMeta } from "@/lib/project/files";
import type {
  AiReply,
  FileMeta,
  FilledDocument,
  FixSuggestion,
  Issue,
  Match,
  Spreadsheet,
  Template,
  TextStyle,
} from "@/lib/project/types";
import { MOCK_SHEETS, classSpreadsheet } from "./spreadsheet";
import { EXTRA_PAGE_THRESHOLD, HALL_TICKET_PLACES, hallTicketTemplate } from "./template";

/*
 * Mock back-end. Deterministic data, simulated latency.
 *
 * File-name triggers (so every edge case can be reached by dropping a file):
 *   spreadsheet: "locked" → password-protected, "broken" → read failed,
 *                "empty" → empty sheet, "sheets" → several sheets to pick from
 *   template:    "locked", "broken", "noplaces" → no places to fill found
 *   any step:    "fail" in the template name → matching fails
 */

class AbortError extends Error {
  constructor() {
    super("Aborted");
    this.name = "AbortError";
  }
}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new AbortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new AbortError());
    });
  });
}

/** Walk through `stages` checklist stages over `ms`, reporting progress. */
async function simulateRead(stages: number, ms: number, opts?: CallOptions<ReadProgress>) {
  const ticks = stages * 4;
  for (let i = 0; i <= ticks; i++) {
    opts?.onProgress?.({ stage: Math.min(stages - 1, Math.floor(i / 4)), fraction: i / ticks });
    if (i < ticks) await wait(ms / ticks, opts?.signal);
  }
}

const has = (f: FileMeta, word: string) => f.name.toLowerCase().includes(word);

const DUP_PLACE = "roll";

/** A shorter wording that fits the place: whole parts of the text ("School, Area, …") while they fit, else whole words. */
export function shorterValue(value: string, placeId: string): string {
  const room = HALL_TICKET_PLACES.find((p) => p.id === placeId)?.capacity ?? 40;
  let out = "";
  for (const part of value.split(", ")) {
    const next = out ? `${out}, ${part}` : part;
    if (next.length > room) break;
    out = next;
  }
  if (out && out !== value) return out;
  const cut = value.slice(0, room + 1);
  return cut.slice(0, Math.max(1, cut.lastIndexOf(" "))).replace(/[\s,;:-]+$/, "");
}

/** What the mock suggests for an issue, best first. */
export function mockFixes(issue: Issue, documents: FilledDocument[]): FixSuggestion[] {
  if (issue.type === "extraPage") return [{ kind: "shrink" }];
  if (issue.type !== "overflow") return [];
  const value = documents.find((d) => d.id === issue.documentId)?.values[issue.placeId] ?? "";
  return [{ kind: "wrap" }, { kind: "shrink" }, { kind: "shorten", value: shorterValue(value, issue.placeId) }];
}

export function fillDocuments(sheet: Spreadsheet, template: Template, matches: Match[]): FilledDocument[] {
  return sheet.rows.map((row, i) => {
    const values: Record<string, string> = {};
    for (const p of template.places) {
      const m = matches.find((x) => x.placeId === p.id);
      values[p.id] = m ? resolveValue(m.source, row) : "";
    }
    return { id: `doc-${i + 1}`, rowIndex: i, values, pageCount: 1, styles: {} };
  });
}

/** What the mock "AI" matches: Std ← Class is the unsure one, Class teacher has no column. */
export function autoMatches(template: Template): Match[] {
  const col = (placeId: string, columnId: string, unsure = false): Match => ({
    placeId,
    source: { kind: "column", columnId },
    unsure,
  });
  const auto: Record<string, Match> = {
    name: { placeId: "name", source: { kind: "join", columnIds: ["first", "last"], separator: "space" }, unsure: false },
    hallTicket: col("hallTicket", "hallTicket"),
    roll: col("roll", "roll"),
    std: col("std", "class", true),
    div: col("div", "division"),
    seat: col("seat", "seat"),
    dob: col("dob", "dob"),
    centre: col("centre", "centre"),
  };
  return template.places.map(
    (p) => auto[p.id] ?? ({ placeId: p.id, source: { kind: "none" }, unsure: false } as Match)
  );
}

/** Finds what needs a person's attention. Order: by document, then by type. */
export function findIssues(
  documents: FilledDocument[],
  template: Template,
  matches: Match[]
): { documents: FilledDocument[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const rollCounts = new Map<string, number>();
  for (const d of documents) {
    const v = d.values[DUP_PLACE];
    if (v) rollCounts.set(v, (rollCounts.get(v) ?? 0) + 1);
  }
  const docs = documents.map((d) => {
    let pageCount = 1;
    for (const p of template.places) {
      const m = matches.find((x) => x.placeId === p.id);
      if (!m || m.source.kind === "none" || m.source.kind === "blank") continue; // left empty on purpose at Match
      const v = d.values[p.id] ?? "";
      const fit = d.styles[p.id]?.fit;
      if (!v.trim()) {
        issues.push({ id: `missing-${d.id}-${p.id}`, type: "missing", documentId: d.id, placeId: p.id });
      } else if (!fit && v.length > EXTRA_PAGE_THRESHOLD) {
        pageCount = 2;
        issues.push({ id: `extraPage-${d.id}-${p.id}`, type: "extraPage", documentId: d.id, placeId: p.id });
      } else if (!fit && p.capacity && v.length > p.capacity) {
        issues.push({ id: `overflow-${d.id}-${p.id}`, type: "overflow", documentId: d.id, placeId: p.id });
      }
      if (p.id === DUP_PLACE && v && (rollCounts.get(v) ?? 0) > 1) {
        issues.push({ id: `duplicate-${d.id}-${p.id}`, type: "duplicate", documentId: d.id, placeId: p.id });
      }
    }
    return pageCount === d.pageCount ? d : { ...d, pageCount };
  });
  return { documents: docs, issues };
}

export const mockBackend: DocfitBackend = {
  async createProject() {
    await wait(150);
    return { id: Math.random().toString(36).slice(2, 8), name: "Untitled project" };
  },

  async readSpreadsheet(input, opts) {
    const file = toFileMeta(input);
    await simulateRead(4, 2400, opts);
    if (has(file, "locked")) return { kind: "problem", problem: "locked" };
    if (has(file, "broken")) return { kind: "problem", problem: "readFailed" };
    if (has(file, "empty")) return { kind: "problem", problem: "empty" };
    if (has(file, "sheets")) return { kind: "pickSheet", sheets: MOCK_SHEETS, suggestedSheetId: "s1" };
    return { kind: "ok", spreadsheet: classSpreadsheet(file) };
  },

  async readSheet(file, sheet, opts) {
    await simulateRead(4, 1200, opts);
    return { ...classSpreadsheet(file), sheetName: sheet.name, sheetCount: MOCK_SHEETS.length };
  },

  async setHeaderRow(spreadsheet, row) {
    await wait(200);
    return { ...classSpreadsheet(spreadsheet.file, row), sheetName: spreadsheet.sheetName, sheetCount: spreadsheet.sheetCount };
  },

  async readTemplate(input, opts) {
    const file = toFileMeta(input);
    await simulateRead(4, 2400, opts);
    if (has(file, "locked")) return { kind: "problem", problem: "locked" };
    if (has(file, "broken")) return { kind: "problem", problem: "readFailed" };
    const template = hallTicketTemplate(file);
    if (has(file, "noplaces") || has(file, "no-places") || has(file, "no_places")) {
      return { kind: "ok", template: { ...template, places: [] } };
    }
    return { kind: "ok", template };
  },

  async matchFields(sheet, template, opts) {
    const matches = autoMatches(template);
    const row = sheet.rows[0] ?? {};
    const preview: Record<string, string> = {};
    for (let i = 0; i <= matches.length; i++) {
      opts?.onProgress?.({ done: i, preview: { ...preview } });
      if (i < matches.length) {
        await wait(420, opts?.signal);
        const m = matches[i];
        preview[m.placeId] = resolveValue(m.source, row) || "—";
      }
    }
    if (has(template.file, "fail")) throw new Error("Matching failed");
    return matches;
  },

  async prepareDocuments({ spreadsheet, template, matches }, opts) {
    const total = spreadsheet.rows.length;
    const step = Math.max(1, Math.ceil(total / 24));
    for (let i = 0; i <= total; i += step) {
      opts?.onProgress?.(i);
      await wait(110, opts?.signal);
    }
    opts?.onProgress?.(total);
    return findIssues(fillDocuments(spreadsheet, template, matches), template, matches);
  },

  async suggestFixes(issue, current, opts) {
    await wait(500, opts?.signal);
    return mockFixes(issue, current.documents);
  },

  async fixIssues(issues, current, opts) {
    await wait(700, opts?.signal);
    const fixable = issues.filter((i) => i.type === "overflow" || i.type === "extraPage");
    const fix = opts?.fix;
    const documents = current.documents.map((d) => {
      const mine = fixable.filter((i) => i.documentId === d.id);
      if (!mine.length) return d;
      const styles = { ...d.styles };
      const values = { ...d.values };
      for (const i of mine) {
        if (fix?.kind === "shorten") {
          // The wording shown in the card when one issue is fixed; worked out per value for "all".
          values[i.placeId] = (issues.length === 1 && fix.value) || shorterValue(values[i.placeId] ?? "", i.placeId);
        } else {
          // Wrapping and a smaller size look the same on the mock page: the text is fitted into its space.
          styles[i.placeId] = { ...styles[i.placeId], fit: true };
        }
      }
      return { ...d, styles, values, pageCount: 1 };
    });
    const ids = new Set(fixable.map((i) => i.id));
    return { documents, issues: current.issues.filter((i) => !ids.has(i.id)) };
  },

  async askAi(prompt, { applyTo, pageCount }, opts): Promise<AiReply> {
    await wait(900, opts?.signal);
    const p = prompt.toLowerCase();
    const where =
      applyTo === "all"
        ? `on ${pageCount} pages`
        : applyTo === "this"
          ? "on this page"
          : `on ${pageCount} ${pageCount === 1 ? "page" : "pages"}`;
    const styles = (s: Record<string, TextStyle>) => s;
    if (p.includes("date of birth") || p.includes("dob")) {
      return { kind: "done", text: `Date of birth made bigger ${where}.`, styles: styles({ dob: { sizeStep: 1 } }) };
    }
    if (p.includes("exam date")) {
      return { kind: "done", text: `Exam dates made bigger ${where}.`, styles: styles({ examDates: { sizeStep: 1 } }) };
    }
    if (p.includes("date")) {
      return { kind: "clarify", text: "Which date do you mean?", options: ["Date of birth", "Exam dates"] };
    }
    if (p.includes("bold") && p.includes("name")) {
      return { kind: "done", text: `Names made bold ${where}.`, styles: styles({ name: { bold: true } }) };
    }
    if (p.includes("fit") || p.includes("one line") || p.includes("long")) {
      return {
        kind: "done",
        text: `Long exam centres now fit their space ${where}.`,
        styles: styles({ centre: { fit: true } }),
      };
    }
    if (p.includes("std") && p.includes("class")) {
      return { kind: "done", text: `"Std" changed to "Class" ${where}.`, labels: { std: "Class" } };
    }
    return { kind: "done", text: `Done. I made that change ${where}.` };
  },

  async exportDocuments(request, opts) {
    for (let i = 0; i <= 10; i++) {
      opts?.onProgress?.(i * 10);
      await wait(180, opts?.signal);
    }
    const ext = request.format === "word" ? "docx" : request.format === "zip" ? "zip" : "pdf";
    return { fileName: `${request.fileName}.${ext}` };
  },
};

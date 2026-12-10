/** Review issues (no AI): overflow, missing, duplicate, extraPage. */
import type { FilledDocument, Issue, IssueType, Match, Spreadsheet, Template } from "@/lib/project/types";
import { valueSize } from "../fill/fill";
import type { AnalysisPlace, EngineAnalysis } from "../template/analysis";
import { valueLength } from "../template/capacity";

/** Places whose values must be unique per student (roll no., seat no., hall ticket no. …). */
const UNIQUE_RE =
  /\broll\b|\bseat\b|hall\s*ticket|admit\s*card|registration|\breg(n|d)?\.?\s*no|enrol|index\s*no|\bexam(ination)?\s*no|candidate\s*(no|number|id)|\bprn\b|admission\s*no|application\s*no|\bsr\.?\s*no|serial|\buid\b|आसन|अनुक्रमांक|बैठक/i;

/** Roll numbers restart in every class and division: they are unique only within one. */
const ROLL_RE = /\broll\b|अनुक्रमांक/i;
const DIVISION_COL_RE = /^\s*(div(ision)?|section|sec)\b|\bdiv(ision)?\b|\bsection\b|तुकडी/i;
const CLASS_COL_RE = /^\s*(class|std|standard|grade)\b|\bclass\b|\bstd\b|इयत्ता|वर्ग/i;

/** Column ids holding the class and the division, by their names (division required). */
function divisionColumns(sheet: Spreadsheet): string[] | null {
  const cols = sheet.columns ?? [];
  const div = cols.find((c) => DIVISION_COL_RE.test(c.name) && !/teacher/i.test(c.name));
  if (!div) return null;
  const cls = cols.find((c) => c !== div && CLASS_COL_RE.test(c.name) && !/teacher/i.test(c.name));
  return cls ? [cls.id, div.id] : [div.id];
}

export function isUniquePlace(p: Pick<AnalysisPlace, "label" | "printedLabel" | "kind">): boolean {
  if (p.kind === "constant" || p.kind === "date") return false;
  return UNIQUE_RE.test(p.label) || UNIQUE_RE.test(p.printedLabel ?? "");
}

export function placeFont(a: EngineAnalysis, p: AnalysisPlace): string | undefined {
  return a.candidates.find((c) => c.id === p.candidateIds[0])?.font;
}

/** How full a place is for this value and style: > 1 means it does not fit on one line. */
export function fillRatio(a: EngineAnalysis, p: AnalysisPlace, value: string, style?: FilledDocument["styles"][string]): number {
  if (!p.capacity || !value) return 0;
  const font = placeFont(a, p);
  const base = p.sz ?? 22;
  const sz = valueSize(base, p.capacity, value, style, font);
  const ratio = (v: string) => valueLength(v, style?.font ?? font, font) / ((p.capacity! * base) / sz);
  // a value with line breaks (Alt+Enter in the sheet: addresses) takes a line for each of its lines,
  // however short they are
  const lines = value.trim().split(/\n+/);
  return lines.length > 1 ? Math.max(lines.length, ...lines.map(ratio)) : ratio(value);
}

/**
 * Whether a value too long for its place harms the page. Not when the teacher let it wrap, nor when it wraps
 * inside a table cell that grows (an added page is reported as extraPage). Analyses from before detector 3
 * do not know a place's flow: they keep the old rule.
 */
export function overflows(a: EngineAnalysis, p: AnalysisPlace, value: string, style?: FilledDocument["styles"][string]): boolean {
  if (style?.wrap || p.flow === "grows") return false;
  return fillRatio(a, p, value, style) > 1;
}

/** Duplicate values are not reported for now; the check is kept so it can be turned on again. */
export const CHECK_DUPLICATES = false;

export const issueId = (type: IssueType, documentId: string, placeId: string) => `${type}:${documentId}:${placeId}`;

export function findIssues(input: {
  template: Template;
  analysis: EngineAnalysis;
  spreadsheet: Spreadsheet;
  matches: Match[];
  documents: FilledDocument[];
  pageCounts: number[];
}, opts: { duplicates?: boolean } = {}): Issue[] {
  const { analysis: a, documents } = input;
  const issues: Issue[] = [];
  const add = (type: IssueType, documentId: string, placeId: string) => issues.push({ id: issueId(type, documentId, placeId), type, documentId, placeId });
  const places = new Map(a.places.map((p) => [p.id, p]));
  // not the places with nothing chosen, nor the ones left blank on purpose
  const matched = input.matches.filter(
    (m) => m.source.kind !== "none" && m.source.kind !== "blank" && !(m.source.kind === "text" && !m.source.text.trim()) && places.has(m.placeId),
  );

  documents.forEach((d, i) => {
    for (const p of a.places) {
      const v = d.values[p.id];
      if (v && overflows(a, p, v, d.styles[p.id])) add("overflow", d.id, p.id);
    }
    for (const m of matched) if (!(d.values[m.placeId] ?? "").trim()) add("missing", d.id, m.placeId);
    const pages = input.pageCounts[i];
    if (pages !== undefined && pages > input.template.pageCount) {
      let worst: string | undefined;
      let worstRatio = -1;
      for (const p of a.places) {
        const r = fillRatio(a, p, d.values[p.id] ?? "", d.styles[p.id]);
        if (r > worstRatio) [worst, worstRatio] = [p.id, r];
      }
      add("extraPage", d.id, worst ?? a.places[0]?.id ?? "");
    }
  });

  if (!(opts.duplicates ?? CHECK_DUPLICATES)) return issues;
  const norm = (v: string) => v.replace(/\s+/g, " ").trim().toLowerCase();
  const divCols = divisionColumns(input.spreadsheet);
  for (const m of matched) {
    if (m.source.kind === "text") continue;
    const p = places.get(m.placeId)!;
    if (!isUniquePlace(p)) continue;
    // roll numbers: duplicates only count within the same class and division (when the sheet has a division)
    const scope = divCols && (ROLL_RE.test(p.label) || ROLL_RE.test(p.printedLabel ?? "")) ? divCols : null;
    const groups = new Map<string, string[]>();
    for (const d of documents) {
      const v = norm(d.values[p.id] ?? "");
      if (!v) continue;
      const row = input.spreadsheet.rows?.[d.rowIndex] ?? {};
      const key = scope ? `${scope.map((c) => norm(row[c] ?? "")).join("\u0000")}\u0000${v}` : v;
      groups.set(key, [...(groups.get(key) ?? []), d.id]);
    }
    for (const ids of groups.values()) if (ids.length > 1) for (const id of ids) add("duplicate", id, p.id);
  }
  return issues;
}

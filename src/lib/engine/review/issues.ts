/** Review issues (no AI): overflow, missing, duplicate, extraPage. */
import type { FilledDocument, Issue, IssueType, Match, Spreadsheet, Template } from "@/lib/project/types";
import { valueSize } from "../fill/fill";
import type { AnalysisPlace, EngineAnalysis } from "../template/analysis";
import { valueLength } from "../template/capacity";

/** Places whose values must be unique per student (roll no., seat no., hall ticket no. …). */
const UNIQUE_RE =
  /\broll\b|\bseat\b|hall\s*ticket|admit\s*card|registration|\breg(n|d)?\.?\s*no|enrol|index\s*no|\bexam(ination)?\s*no|candidate\s*(no|number|id)|\bprn\b|admission\s*no|application\s*no|\bsr\.?\s*no|serial|\buid\b|आसन|अनुक्रमांक|बैठक/i;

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
  return valueLength(value, font) / ((p.capacity * base) / sz);
}

export const issueId = (type: IssueType, documentId: string, placeId: string) => `${type}:${documentId}:${placeId}`;

export function findIssues(input: {
  template: Template;
  analysis: EngineAnalysis;
  spreadsheet: Spreadsheet;
  matches: Match[];
  documents: FilledDocument[];
  pageCounts: number[];
}): Issue[] {
  const { analysis: a, documents } = input;
  const issues: Issue[] = [];
  const add = (type: IssueType, documentId: string, placeId: string) => issues.push({ id: issueId(type, documentId, placeId), type, documentId, placeId });
  const places = new Map(a.places.map((p) => [p.id, p]));
  const matched = input.matches.filter((m) => m.source.kind !== "none" && places.has(m.placeId));

  documents.forEach((d, i) => {
    for (const p of a.places) {
      const v = d.values[p.id];
      if (v && fillRatio(a, p, v, d.styles[p.id]) > 1) add("overflow", d.id, p.id);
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

  for (const m of matched) {
    if (m.source.kind === "text") continue;
    const p = places.get(m.placeId)!;
    if (!isUniquePlace(p)) continue;
    const groups = new Map<string, string[]>();
    for (const d of documents) {
      const v = (d.values[p.id] ?? "").replace(/\s+/g, " ").trim().toLowerCase();
      if (!v) continue;
      groups.set(v, [...(groups.get(v) ?? []), d.id]);
    }
    for (const ids of groups.values()) if (ids.length > 1) for (const id of ids) add("duplicate", id, p.id);
  }
  return issues;
}

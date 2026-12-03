/** Template analysis from the ground-truth files instead of AI labels (deterministic tests). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Match, Spreadsheet, Template } from "@/lib/project/types";
import { buildAnalysis, placesForTemplate, type EngineAnalysis } from "../../template/analysis";
import { measureCandidates } from "../../template/capacity";
import { analyzeXml, type Analysis } from "../../template/detect";
import { fingerprint, openDocx } from "../../template/docx";
import type { CandidateLabel, Kind } from "../../template/label";
import { pageGeometry } from "../../template/layout";
import { align, loadTruth, type Truth } from "./truth";

export const ROOT = join(__dirname, "..", "..", "..", "..", "..");
export const TEMPLATES = join(ROOT, "samples", "templates");
export const SHEETS = join(ROOT, "samples", "spreadsheets");
export const TEMPLATE_NAMES = ["ht01_underscores", "ht02_table_cells", "ht03_inline_sentence", "ht04_last_year_filled", "ht05_colon_only", "ht06_placeholders", "ht07_mixed_marathi", "ht08_tricky"];

export interface OracleTemplate {
  name: string;
  bytes: Uint8Array;
  truth: Truth;
  detected: Analysis;
  analysis: EngineAnalysis;
  template: Template;
  /** truth place id -> engine place id (fill places) */
  placeOf: Map<string, string>;
}

export async function oracleTemplate(name: string, pageCount = 1): Promise<OracleTemplate> {
  const bytes = new Uint8Array(readFileSync(join(TEMPLATES, `${name}.docx`)));
  const truth = loadTruth(join(TEMPLATES, `${name}.truth.json`));
  const o = await openDocx(bytes, "docx");
  if (!o.ok) throw new Error(o.detail);
  const a = analyzeXml(o.pkg.documentXml);
  const al = align(truth, a.plain, a.internals);
  const labels: CandidateLabel[] = a.candidates.map((c) => {
    const i = al.findIndex((x) => x.candId === c.id);
    const tp = i >= 0 ? truth.places[i] : undefined;
    if (!tp) return { id: c.id, action: "leave", label: "static", kind: "static" };
    const constant = typeof tp.column === "string" && tp.column.startsWith("CONSTANT:") ? tp.column.slice(9) : undefined;
    return { id: c.id, action: tp.action, label: tp.id, kind: (constant ? "constant" : tp.kind) as Kind, constantValue: constant };
  });
  const page = pageGeometry(a.body);
  const analysis = buildAnalysis({
    fingerprint: fingerprint(o.pkg.documentXml),
    pageSize: page.size,
    pageCount,
    candidates: a.candidates,
    labels,
    metrics: measureCandidates(a, o.pkg.styles, page),
    rendered: a.rendered,
  });
  const placeOf = new Map<string, string>();
  truth.places.forEach((tp, i) => {
    const cid = al[i].candId;
    const c = analysis.candidates.find((x) => x.id === cid);
    if (c?.placeId && tp.action === "fill") placeOf.set(tp.id, c.placeId);
  });
  const template: Template = { file: { name: `${name}.docx`, size: bytes.length, ext: "docx" }, pageCount, pageSize: page.size, places: placesForTemplate(analysis) };
  return { name, bytes, truth, detected: a, analysis, template, placeOf };
}

/** Matches from the truth file's `column` (the expected answer of the AI matcher). */
export function oracleMatches(t: OracleTemplate, sheet: Spreadsheet): Match[] {
  const colId = (name: string) => {
    const c = sheet.columns.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!c) throw new Error(`column ${name} not in spreadsheet`);
    return c.id;
  };
  const out: Match[] = [];
  const seen = new Set<string>();
  for (const tp of t.truth.places) {
    const placeId = t.placeOf.get(tp.id);
    if (!placeId || seen.has(placeId) || tp.column === null) continue;
    seen.add(placeId);
    const col = tp.column;
    if (Array.isArray(col)) out.push({ placeId, source: { kind: "join", columnIds: col.map(colId), separator: "space" }, unsure: false });
    else if (col.startsWith("CONSTANT:")) out.push({ placeId, source: { kind: "text", text: col.slice(9) }, unsure: false });
    else out.push({ placeId, source: { kind: "column", columnId: colId(col) }, unsure: false });
  }
  return out;
}

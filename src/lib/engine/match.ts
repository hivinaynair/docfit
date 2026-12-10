/**
 * Column matching: the model sees the place labels, the column headers and at most 5 sample rows,
 * never the whole sheet. Ported from spikes/model-eval/src/match.ts.
 */
import { z } from "zod";
import type { Match, MatchSource, Spreadsheet, Template } from "@/lib/project/types";
import { AiCallError, callAi, checkIds } from "./ai/call";
import type { AiUsage, WithUsage } from "./contract";
import type { EngineAnalysis } from "./template/analysis";

export const MAX_SAMPLE_ROWS = 5;

// Flat schema (no unions/optionals) so it works with strict structured outputs on every provider.
const RawMatch = z.object({
  place_id: z.string(),
  type: z.enum(["column", "join", "constant", "none"]),
  columns: z.array(z.string()).describe("column: exactly one header; join: 2+ headers in order; otherwise []"),
  separator: z.enum(["space", "comma", "none"]).nullable().describe("join only: 'space' (First + Last name), 'comma', or 'none' (written together, e.g. a prefix + number); else null"),
  text: z.string().nullable().describe("constant only; else null"),
  confidence: z.enum(["high", "low"]),
});
export const MatchSchema = z.object({ matches: z.array(RawMatch) });

export const MATCH_INSTRUCTIONS = `You connect the places of a school document template to the columns of a student spreadsheet.
For each place choose its source:
- "column": one spreadsheet column (copy the header text exactly).
- "join": several columns combined in order with a separator, "space", "comma" or "none" (e.g. First Name + Last Name -> "Asha Rao" with "space"; Div + Roll No -> "B12" with "none"). Use only when the place clearly needs more than one column.
- "constant": the same text on every copy, only when no column fits (places of kind "constant", e.g. date of issue); give the text, or "" if unknown. A column that fits always wins over a constant, whatever the place's kind.
- "none": no column fits.
Use the sample values to check formats (e.g. which column really holds the date of birth). Set confidence "low" when unsure or when several columns could fit.
Return every place id exactly once.`;

/** Up to 5 sample rows: the most complete of the first rows, in sheet order. */
export function sampleRows(sheet: Spreadsheet): string[][] {
  const rows = sheet.rows.slice(0, 20);
  const filled = (r: Record<string, string>) => sheet.columns.filter((c) => (r[c.id] ?? "") !== "").length;
  const picked = rows
    .map((r, i) => ({ r, i, n: filled(r) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, MAX_SAMPLE_ROWS)
    .sort((a, b) => a.i - b.i);
  return picked.map(({ r }) => sheet.columns.map((c) => r[c.id] ?? ""));
}

/** A cell as the prompt's table shows it: one line, no column separator, not too long. */
const promptCell = (s: string, max = 40) => s.replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, max);
/** A column name as the prompt shows it (the AI answers with this text: see validateMatches). */
const promptName = (s: string) => promptCell(s, 80);

export function matchPrompt(analysis: EngineAnalysis, sheet: Spreadsheet): string {
  const line = (r: string[]) => "| " + r.join(" | ") + " |";
  const table = [line(sheet.columns.map((c) => promptName(c.name))), ...sampleRows(sheet).map((r) => line(r.map((v) => promptCell(v))))].join("\n");
  const places = analysis.places
    .map((p) => {
      const printed = p.printedLabel && p.printedLabel !== p.label ? `; printed as "${p.printedLabel}"` : "";
      const constant = p.kind === "constant" && p.constantValue ? `; template shows "${p.constantValue}"` : "";
      return `${p.id}: ${p.label} (${p.kind}${printed}${constant})`;
    })
    .join("\n");
  const n = Math.min(MAX_SAMPLE_ROWS, sheet.rows.length);
  return `PLACES:\n${places}\n\nSPREADSHEET (headers + ${n} sample rows):\n${table}`;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function validateMatches(out: z.infer<typeof MatchSchema>, analysis: EngineAnalysis, sheet: Spreadsheet): Match[] | string {
  const ids = analysis.places.map((p) => p.id);
  const p = checkIds(
    out.matches.map((m) => m.place_id),
    ids,
  );
  if (p) return p;
  // by its name, and by its name as the prompt showed it (cut short, "|" replaced)
  const colByName = new Map<string, string>();
  for (const c of sheet.columns) for (const k of [norm(c.name), norm(promptName(c.name))]) if (!colByName.has(k)) colByName.set(k, c.id);
  const byId = new Map(out.matches.map((m) => [m.place_id, m]));
  const result: Match[] = [];
  for (const place of analysis.places) {
    const m = byId.get(place.id)!;
    const cols: string[] = [];
    for (const h of m.columns) {
      const id = colByName.get(norm(h));
      if (!id) return `unknown column "${h}" for ${place.id}`;
      cols.push(id);
    }
    let source: MatchSource;
    if (m.type === "column") {
      if (cols.length !== 1) return `${place.id}: "column" needs exactly one column`;
      source = { kind: "column", columnId: cols[0] };
    } else if (m.type === "join") {
      if (cols.length === 1) source = { kind: "column", columnId: cols[0] };
      else if (cols.length >= 2) source = { kind: "join", columnIds: cols, separator: m.separator ?? "space" };
      else return `${place.id}: "join" needs columns`;
    } else {
      // "same text" only with a text to put in; with none the place shows as empty, for the teacher to fill
      const text = (m.type === "constant" ? (m.text ?? "").trim() : "") || (m.type === "constant" || place.kind === "constant" ? place.constantValue || "" : "");
      source = text ? { kind: "text", text } : { kind: "none" };
    }
    result.push({ placeId: place.id, source, unsure: m.confidence === "low" });
  }
  return result;
}

/* ---------------------------------------------------------------- heuristic fallback (no AI) */

const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[’']s\b/g, "")
      .split(/[^a-z0-9ऀ-ॿ]+/)
      .filter((t) => t && !["of", "the", "no", "number", "s"].includes(t)),
  );

/** Used only when both AI models fail: best header by word overlap, always marked unsure. */
export function heuristicMatches(analysis: EngineAnalysis, sheet: Spreadsheet): Match[] {
  return analysis.places.map((p) => {
    if (p.kind === "constant") return { placeId: p.id, source: p.constantValue ? { kind: "text", text: p.constantValue } : { kind: "none" }, unsure: true };
    const want = tokens(`${p.label} ${p.printedLabel ?? ""}`);
    let best: { id: string; score: number } | undefined;
    for (const c of sheet.columns) {
      const have = tokens(c.name);
      const score = [...have].filter((t) => want.has(t)).length / Math.max(1, have.size);
      if (score > 0 && (!best || score > best.score)) best = { id: c.id, score };
    }
    return { placeId: p.id, source: best ? { kind: "column", columnId: best.id } : { kind: "none" }, unsure: true };
  });
}

export async function matchFields(template: Template, full: EngineAnalysis, sheet: Spreadsheet): Promise<WithUsage<Match[]>> {
  // match the template's places as the platform shows them (labels may have been edited)
  const shown = new Map(template.places.map((p) => [p.id, p]));
  const analysis: EngineAnalysis = {
    ...full,
    places: full.places.filter((p) => !shown.size || shown.has(p.id)).map((p) => ({ ...p, label: shown.get(p.id)?.label || p.label })),
  };
  if (!analysis.places.length) return { value: [], usage: [] };
  try {
    return await callAi({
      task: "match",
      instructions: MATCH_INSTRUCTIONS,
      prompt: matchPrompt(analysis, sheet),
      schema: MatchSchema,
      validate: (out) => validateMatches(out, analysis, sheet),
      maxOutputTokens: 800 + analysis.places.length * 120,
    });
  } catch (e) {
    if (!(e instanceof AiCallError)) throw e;
    const usage: AiUsage[] = e.usage;
    return { value: heuristicMatches(analysis, sheet), usage };
  }
}

/**
 * Matching task: map spreadsheet columns to the labelled fill places.
 * Only headers + a few sample rows go to the model, never the full sheet.
 */
import { z } from "zod";
import { callStructured, type CallResult, type ReasoningMode } from "./llm.ts";

export interface FillPlace {
  id: string;
  label: string;
  kind: string;
}

export type Source =
  | { type: "column"; column: string }
  | { type: "join"; columns: string[]; separator: string }
  | { type: "constant"; text: string }
  | { type: "none" };

export interface Match {
  place_id: string;
  source: Source;
  confidence: "high" | "low";
}

// Flat schema (no unions/optionals) so it works with strict structured outputs on every provider.
const RawMatch = z.object({
  place_id: z.string(),
  type: z.enum(["column", "join", "constant", "none"]),
  columns: z.array(z.string()).describe("column: exactly one header; join: 2+ headers in order; otherwise []"),
  separator: z.string().nullable().describe("join only, e.g. ' ' or ' - '; else null"),
  text: z.string().nullable().describe("constant only; else null"),
  confidence: z.enum(["high", "low"]),
});
export const MatchSchema = z.object({ matches: z.array(RawMatch) });
type RawOut = z.infer<typeof MatchSchema>;

export const MATCH_INSTRUCTIONS = `You connect the places of a school document template to the columns of a student spreadsheet.
For each place choose its source:
- "column": one spreadsheet column (copy the header text exactly).
- "join": several columns combined in order with a separator (e.g. Class + Section -> "X - B", First + Last name -> "Asha Rao"). Use only when the place clearly needs more than one column.
- "constant": the same text on every copy (only for places of kind "constant", or when no column fits but the value is obviously fixed); give the text, or "" if unknown.
- "none": no column fits.
Use the sample values to check formats (e.g. which column really holds the date of birth). Set confidence "low" when unsure or when several columns could fit.
Return every place id exactly once.`;

export function matchPrompt(places: FillPlace[], headers: string[], sampleRows: string[][]): string {
  const table = [headers, ...sampleRows].map((r) => "| " + r.map((c) => (c ?? "").toString().replace(/\s+/g, " ").slice(0, 40)).join(" | ") + " |").join("\n");
  const pl = places.map((p) => `${p.id}: ${p.label} (${p.kind})`).join("\n");
  return `PLACES:\n${pl}\n\nSPREADSHEET (headers + ${sampleRows.length} sample rows):\n${table}`;
}

export function normalizeMatches(raw: RawOut | undefined): Match[] {
  return (raw?.matches ?? []).map((m) => {
    let source: Source;
    if (m.type === "column" && m.columns.length >= 1) source = { type: "column", column: m.columns[0] };
    else if (m.type === "join" && m.columns.length >= 1) source = m.columns.length === 1 ? { type: "column", column: m.columns[0] } : { type: "join", columns: m.columns, separator: m.separator ?? " " };
    else if (m.type === "constant") source = { type: "constant", text: m.text ?? "" };
    else source = { type: "none" };
    return { place_id: m.place_id, source, confidence: m.confidence };
  });
}

export interface MatchOpts {
  maxOutputTokens?: number;
  reasoningMode?: ReasoningMode;
  reasoningLevel?: string;
}

export async function matchColumns(
  model: string,
  places: FillPlace[],
  headers: string[],
  sampleRows: string[][],
  opts: MatchOpts = {},
): Promise<CallResult<RawOut> & { matches?: Match[] }> {
  const r = await callStructured({
    model,
    instructions: MATCH_INSTRUCTIONS,
    prompt: matchPrompt(places, headers, sampleRows.slice(0, 5)),
    schema: MatchSchema,
    maxOutputTokens: opts.maxOutputTokens ?? 2000,
    reasoningMode: opts.reasoningMode,
    reasoningLevel: opts.reasoningLevel,
  });
  return { ...r, matches: r.ok ? normalizeMatches(r.output) : undefined };
}

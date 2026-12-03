/**
 * Labelling task: the model says WHAT each detector candidate is. It never invents positions.
 */
import { z } from "zod";
import type { Candidate } from "./detect.ts";
import { callStructured, type CallResult, type ReasoningMode } from "./llm.ts";

export const KINDS = ["text", "date", "number", "constant", "signature", "photo", "office_use", "static"] as const;

export const PlaceSchema = z.object({
  id: z.string().describe("candidate id, e.g. B7"),
  action: z.enum(["fill", "leave"]),
  label: z.string().describe("short human label, e.g. 'Student name'; for leave/static a short description"),
  kind: z.enum(KINDS),
  constant_value: z.string().nullable().describe("only for kind=constant when the value is printed in the template; else null"),
});
export const LabelSchema = z.object({ places: z.array(PlaceSchema) });
export type Place = z.infer<typeof PlaceSchema>;
export type LabelOutput = z.infer<typeof LabelSchema>;

// Stable instructions (no per-template content) so provider prompt caching can apply.
export const LABEL_INSTRUCTIONS = `You label the blanks of a school document template (hall ticket, admit card, report card, certificate) that a teacher fills once per student from a spreadsheet.

Code has already found candidate places and marked them inline in the document text:
  ⟦B7⟧            an empty blank (underscores, dots, underlined space, empty table cell, nothing after a "Label:")
  ⟦B7: some text⟧ a candidate that currently holds text
Tables are shown as "| cell | cell |" rows, "[box: …]" is a bordered box, "[textbox]" a floating text box.

For EVERY candidate id decide:
- action "fill" + kind text|date|number: a value that differs per student (name, roll no., class, section, seat no., date of birth, father's/mother's name, admission no., subjects …). Text that looks like a previous student's value (a real name, a number, a date, a placeholder like {{name}} or «Name») is a per-student value to fill.
- action "fill" + kind "constant": the same value on every copy and meant to be printed (e.g. date of issue, exam centre, session/year when it is a blank or placeholder). Put the printed value in constant_value if the template already shows it, else null.
- action "leave" + kind "signature" | "photo" | "office_use": signatures (anyone's), photo boxes, "for office use" areas — never printed.
- action "leave" + kind "text"/"date"/"number": a blank the student or staff fills by hand that cannot come from a student spreadsheet.
- action "leave" + kind "static": not a blank at all — headings, instructions, notes, fixed timetable entries, school name/address, already-correct fixed text.

label: 2–5 words naming the field from the nearby label text, in the document's wording style: "Student name", "Roll no.", "Seat no.", "Date of birth", "Father's name", "Class", "Section". Use the label that the blank belongs to (normally the text right before it, or the column/row header in tables).

Return every candidate id exactly once, in order. Do not add ids that are not in the list.`;

export function labelPrompt(rendered: string, candidates: Candidate[]): string {
  const ids = candidates.map((c) => c.id).join(", ");
  return `DOCUMENT:\n${rendered}\nCANDIDATE IDS (${candidates.length}): ${ids}`;
}

export interface LabelOpts {
  maxOutputTokens?: number;
  reasoningMode?: ReasoningMode;
  reasoningLevel?: string;
}

export async function labelTemplate(model: string, rendered: string, candidates: Candidate[], opts: LabelOpts = {}): Promise<CallResult<LabelOutput>> {
  return callStructured({
    model,
    instructions: LABEL_INSTRUCTIONS,
    prompt: labelPrompt(rendered, candidates),
    schema: LabelSchema,
    maxOutputTokens: opts.maxOutputTokens ?? 4000,
    reasoningMode: opts.reasoningMode,
    reasoningLevel: opts.reasoningLevel,
  });
}

/** coverage check: every candidate exactly once, no unknown ids */
export function checkCoverage(out: LabelOutput | undefined, candidates: Candidate[]) {
  const want = new Set(candidates.map((c) => c.id));
  const seen = new Map<string, number>();
  for (const p of out?.places ?? []) seen.set(p.id, (seen.get(p.id) ?? 0) + 1);
  const missing = [...want].filter((id) => !seen.has(id));
  const duplicate = [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  const unknown = [...seen.keys()].filter((id) => !want.has(id));
  return { missing, duplicate, unknown, complete: missing.length === 0 && duplicate.length === 0 && unknown.length === 0 };
}

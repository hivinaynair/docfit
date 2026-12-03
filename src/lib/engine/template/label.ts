/**
 * Labelling: the model says WHAT each detected candidate is (fill / leave / static / constant, a label
 * and a kind). It never invents positions. Ported from spikes/model-eval/src/label.ts.
 */
import { z } from "zod";
import { callAi, checkIds } from "../ai/call";
import type { AiUsage } from "../contract";
import type { Candidate } from "./detect";

export const KINDS = ["text", "date", "number", "constant", "signature", "photo", "office_use", "static"] as const;
export type Kind = (typeof KINDS)[number];

const PlaceSchema = z.object({
  id: z.string().describe("candidate id, e.g. B7"),
  action: z.enum(["fill", "leave"]),
  label: z.string().describe("short human label, e.g. 'Student name'; for leave/static a short description"),
  kind: z.enum(KINDS),
  constant_value: z.string().nullable().describe("only for kind=constant when the value is printed in the template; else null"),
});
export const LabelSchema = z.object({ places: z.array(PlaceSchema) });

export interface CandidateLabel {
  id: string;
  action: "fill" | "leave";
  label: string;
  kind: Kind;
  constantValue?: string;
}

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
  return `DOCUMENT:\n${rendered}\nCANDIDATE IDS (${candidates.length}): ${candidates.map((c) => c.id).join(", ")}`;
}

const LEAVE_ONLY = new Set<Kind>(["signature", "photo", "office_use", "static"]);

/** Strict checks + normalisation of the model's answer. */
export function validateLabels(out: z.infer<typeof LabelSchema>, candidates: Candidate[]): CandidateLabel[] | string {
  const idProblem = checkIds(
    out.places.map((p) => p.id),
    candidates.map((c) => c.id),
  );
  if (idProblem) return idProblem;
  const byId = new Map(out.places.map((p) => [p.id, p]));
  const result: CandidateLabel[] = [];
  for (const c of candidates) {
    const p = byId.get(c.id)!;
    const label = p.label.replace(/\s+/g, " ").trim();
    let action = p.action;
    if (LEAVE_ONLY.has(p.kind)) action = "leave";
    if (p.kind === "constant") action = "fill";
    if (action === "fill" && !label) return `fill place ${c.id} has no label`;
    if (label.length > 80) return `label of ${c.id} is too long`;
    const constantValue = p.kind === "constant" && p.constant_value?.trim() ? p.constant_value.trim() : undefined;
    result.push({ id: c.id, action, label: label || c.hint || c.id, kind: p.kind, constantValue });
  }
  return result;
}

export async function labelCandidates(rendered: string, candidates: Candidate[]): Promise<{ value: CandidateLabel[]; usage: AiUsage[] }> {
  if (!candidates.length) return { value: [], usage: [] };
  return callAi({
    task: "label",
    instructions: LABEL_INSTRUCTIONS,
    prompt: labelPrompt(rendered, candidates),
    schema: LabelSchema,
    validate: (out) => validateLabels(out, candidates),
    maxOutputTokens: Math.min(16000, 1500 + candidates.length * 80),
  });
}

/* ---------------------------------------------------------------- heuristic fallback (no AI) */

const SIGN_RE = /signature|sign\b|signed|स्वाक्षरी|हस्ताक्षर|principal\s*$|invigilator/i;
const OFFICE_RE = /office use|verified by|for office/i;

/** Used only when both AI models fail: label from the detector's hints. */
export function heuristicLabels(candidates: Candidate[]): CandidateLabel[] {
  return candidates.map((c) => {
    const hint = (c.hint ?? "").trim();
    if (c.rule === "box" || /photo/i.test(hint)) return { id: c.id, action: "leave", label: "Photo", kind: "photo" };
    if (SIGN_RE.test(hint)) return { id: c.id, action: "leave", label: hint || "Signature", kind: "signature" };
    if (OFFICE_RE.test(hint)) return { id: c.id, action: "leave", label: hint || "Office use", kind: "office_use" };
    if (!hint) return { id: c.id, action: "leave", label: c.text.slice(0, 40) || c.id, kind: "static" };
    const kind: Kind = /date|dob|birth/i.test(hint) ? "date" : /\bno\b|number|roll|seat/i.test(hint) ? "number" : "text";
    return { id: c.id, action: "fill", label: hint.replace(/[\s:.–-]+$/, ""), kind };
  });
}

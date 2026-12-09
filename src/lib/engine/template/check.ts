/**
 * A second look at a template after its places are found: a vision model compares the template as it
 * was uploaded with the same template that has a marker written into every place, and says whether each
 * marker sits where a person would write, whether its name is right, and whether a blank was missed.
 *
 * The model never moves anything. A better name is taken, a place that is no blank is dropped, and the
 * rest (a value in the wrong spot, a missed blank) is only reported for the person to look at. Places are
 * dropped only when the model names a few: an answer that calls much of the template no blank at all is
 * more likely a misreading, and it changes nothing. What is only reported is always reported: a template
 * that converted badly is exactly the one where most values sit in the wrong spot.
 */
import { z } from "zod";
import type { Place, TemplateCheck } from "@/lib/project/types";
import { aiModels, callAi, type AiImage } from "../ai/call";
import type { AiUsage } from "../contract";
import { placesForTemplate, type EngineAnalysis } from "./analysis";

/** Pages the model is shown; places on later pages are not checked. */
export const CHECK_PAGES = 3;
const MAX_PLACES = 120;

const VERDICTS = ["ok", "wrong_label", "wrong_spot", "not_a_blank"] as const;
export const CheckSchema = z.object({
  places: z.array(
    z.object({
      n: z.number().int().describe("the marker's number"),
      verdict: z.enum(VERDICTS),
      label: z.string().nullable().describe("only for wrong_label: the right short name, as printed on the template; else null"),
    }),
  ),
  missed: z.array(z.object({ label: z.string().describe("the printed label of a blank that got no marker") })),
});
export type CheckAnswer = z.infer<typeof CheckSchema>;

// Stable instructions (no per-template content) so provider prompt caching can apply.
export const CHECK_INSTRUCTIONS = `You check a document template (payslip, hall ticket, certificate, letter, form) that a program has prepared for filling in from a spreadsheet, one copy per row.

You get pictures of two versions of the same pages:
  A: the template as the person uploaded it.
  B: the same template after the program wrote a marker such as [7] into every place it will fill in.
A list says what the program believes each marker is, e.g. "[7] = Employee Name".

For EVERY marker in the list give one verdict:
- ok: the marker sits where a person would write that value (on its line, in its box, in its cell, after its label), and the name is right.
- wrong_label: the spot is right but the name is wrong. Put the right short name in "label", using the words printed on the template.
- wrong_spot: the marker is not where that value belongs: on top of a label, in another field's space, outside its box or line, or it replaced printed text that should have stayed. Compare with picture A.
- not_a_blank: nothing should be written there on any copy: decoration, a heading, fixed printed text, or a space for a signature, stamp, photo or office use.

Then list in "missed" every blank you can see in picture A that got no marker in picture B and whose value would differ from copy to copy. Name each by its printed label. Do not list signature, stamp, photo or office-use spaces, and do not list a blank that has a marker.

Be careful and conservative: the program is usually right. When you are not sure, say ok, and leave "missed" empty rather than guess. Markers are small: look closely before saying one is missing or misplaced.`;

/** The marker written into each place for picture B, and which place each number is. */
export function checkMarkers(a: EngineAnalysis): { values: Record<string, string>; places: { n: number; id: string; label: string }[] } {
  const places = a.places.slice(0, MAX_PLACES).map((p, i) => ({ n: i + 1, id: p.id, label: p.label }));
  return { values: Object.fromEntries(places.map((p) => [p.id, `[${p.n}]`])), places };
}

function validate(out: CheckAnswer, known: Set<number>): CheckAnswer | string {
  const seen = new Set<number>();
  for (const p of out.places) {
    if (!known.has(p.n)) return `unknown marker ${p.n}`;
    if (seen.has(p.n)) return `marker ${p.n} answered twice`;
    seen.add(p.n);
  }
  if (out.missed.length > 40) return "too many missed blanks";
  return out;
}

export interface CheckInput {
  analysis: EngineAnalysis;
  /** the template as uploaded, first pages */
  original: AiImage[];
  /** the template with markers, same pages */
  marked: AiImage[];
}

export interface CheckResult {
  analysis: EngineAnalysis;
  places: Place[];
  /** null: nothing to tell the person (all fine, or the answer was not believed) */
  check: TemplateCheck | null;
}

const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[\s:.–-]+$/, "").trim();
const key = (s: string) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Take what can be trusted from the model's answer (see the file comment). */
export function applyCheck(analysis: EngineAnalysis, answer: CheckAnswer): CheckResult {
  const { places: numbered } = checkMarkers(analysis);
  const idOf = new Map(numbered.map((p) => [p.n, p.id]));
  const total = numbered.length;
  const by = (v: (typeof VERDICTS)[number]) => answer.places.filter((p) => p.verdict === v);
  const wrongSpot = by("wrong_spot");
  const notBlank = by("not_a_blank");
  const a: EngineAnalysis = structuredClone(analysis);
  const placeById = new Map(a.places.map((p) => [p.id, p]));
  let relabelled = 0;
  for (const p of by("wrong_label")) {
    const place = placeById.get(idOf.get(p.n)!);
    const label = clean(p.label ?? "");
    if (!place || !label || label.length > 60 || !/\p{L}/u.test(label) || key(label) === key(place.label)) continue;
    place.label = label;
    for (const c of a.candidates) if (place.candidateIds.includes(c.id)) c.label = label;
    relabelled++;
  }
  // a few places that are no blanks are dropped; many, and it is the answer that is doubted
  const drop = notBlank.length <= Math.max(2, total / 5) ? new Set(notBlank.map((p) => idOf.get(p.n)!)) : new Set<string>();
  if (drop.size) {
    for (const c of a.candidates)
      if (c.placeId && drop.has(c.placeId)) {
        c.action = "leave";
        delete c.placeId;
      }
    a.places = a.places.filter((p) => !drop.has(p.id));
  }
  const have = new Set(a.places.map((p) => key(p.label)));
  const missed: string[] = [];
  for (const m of answer.missed) {
    const label = clean(m.label);
    if (!label || label.length > 60 || !/\p{L}/u.test(label) || have.has(key(label))) continue;
    have.add(key(label));
    missed.push(label);
  }
  const unsure = wrongSpot.map((p) => placeById.get(idOf.get(p.n)!)).filter((p) => p && !drop.has(p.id)).map((p) => p!.label);
  const check: TemplateCheck | null = missed.length || unsure.length ? { missed, unsure } : null;
  return { analysis: relabelled || drop.size ? a : analysis, places: placesForTemplate(relabelled || drop.size ? a : analysis), check };
}

function prompt(a: EngineAnalysis, pages: number): string {
  const { places } = checkMarkers(a);
  const all = a.pageCount <= pages && a.places.length <= MAX_PLACES;
  return [
    `The template has ${a.pageCount} page${a.pageCount === 1 ? "" : "s"}; you see ${all ? "all of it" : `the first ${pages}`}.`,
    all
      ? "Every marker in the list should be visible in picture B: one you cannot find after looking closely is wrong_spot."
      : "Markers on pages you do not see cannot be checked: say ok for those.",
    "",
    "Markers:",
    ...places.map((p) => `[${p.n}] = ${p.label}`),
  ].join("\n");
}

/** One vision call; throws AiCallError when the model fails (the caller carries on without the check). */
export async function checkTemplate(input: CheckInput): Promise<{ value: CheckResult; usage: AiUsage[] }> {
  const { analysis } = input;
  const pages = Math.min(input.original.length, input.marked.length, CHECK_PAGES);
  if (!analysis.places.length || !pages) return { value: { analysis, places: placesForTemplate(analysis), check: null }, usage: [] };
  const known = new Set(checkMarkers(analysis).places.map((p) => p.n));
  const images: AiImage[] = [];
  for (let i = 0; i < pages; i++) {
    images.push({ ...input.original[i], caption: `Picture A, page ${i + 1}: as uploaded` });
    images.push({ ...input.marked[i], caption: `Picture B, page ${i + 1}: with markers` });
  }
  const r = await callAi({
    task: "check",
    instructions: CHECK_INSTRUCTIONS,
    prompt: prompt(analysis, pages),
    images,
    models: [aiModels().vision],
    schema: CheckSchema,
    validate: (out) => validate(out, known),
    maxOutputTokens: Math.min(12000, 1500 + analysis.places.length * 40),
    timeoutMs: 60_000,
  });
  if (process.env.DOCFIT_AI_DEBUG) console.warn(`[docfit ai] check: ${JSON.stringify(r.value)}`);
  return { value: applyCheck(analysis, r.value), usage: r.usage };
}

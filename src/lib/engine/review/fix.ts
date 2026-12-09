/** Fixes for review issues: suggestFixes (what would work for one issue) and fixIssues (the edit ops). */
import { z } from "zod";
import type { FilledDocument, FixSuggestion, Issue } from "@/lib/project/types";
import { AiCallError, callAi, checkIds } from "../ai/call";
import type { AiUsage, EditOp, WithUsage } from "../contract";
import type { AnalysisPlace, EngineAnalysis } from "../template/analysis";
import { valueLength } from "../template/capacity";
import { fillRatio } from "./issues";

const ShortenSchema = z.object({
  items: z.array(z.object({ id: z.string(), short: z.string().describe("the shortened value") })),
});

export const SHORTEN_INSTRUCTIONS = `You shorten values printed on school documents (hall tickets, admit cards) so they fit a limited space.
For each item, return a shorter version of "value" that is at most "max" characters long.
Keep the meaning and every identifying part a reader needs: for addresses keep the building/place name, area and city, drop directions and landmarks, and use standard abbreviations (Rd., Nr., Bldg., Opp., No.). For person names keep the first and last name and turn middle names into initials. Never invent or translate anything; keep the original script and spelling.
Return every id exactly once.`;

interface ShortenItem {
  id: string;
  label: string;
  value: string;
  max: number;
}

async function shorten(items: ShortenItem[]): Promise<{ value: Map<string, string>; usage: AiUsage[] }> {
  const prompt = `ITEMS:\n${JSON.stringify(items.map((i) => ({ id: i.id, label: i.label, value: i.value, max: i.max })), null, 1)}`;
  const r = await callAi({
    task: "shorten",
    instructions: SHORTEN_INSTRUCTIONS,
    prompt,
    schema: ShortenSchema,
    maxOutputTokens: 400 + items.length * 120,
    validate: (out) => {
      const p = checkIds(
        out.items.map((x) => x.id),
        items.map((x) => x.id),
      );
      if (p) return p;
      const byId = new Map(items.map((i) => [i.id, i]));
      const res = new Map<string, string>();
      for (const x of out.items) {
        const it = byId.get(x.id)!;
        const s = x.short.replace(/\s+/g, " ").trim();
        if (!s) return `empty value for ${x.id}`;
        if (valueLength(s) > it.max + 0.5) return `value for ${x.id} is ${s.length} characters, more than ${it.max}`;
        res.set(x.id, s);
      }
      return res;
    },
  });
  return r;
}

/** shorten, without throwing: AI failures leave the values out and keep the usage. */
async function tryShorten(items: ShortenItem[]): Promise<{ value: Map<string, string>; usage: AiUsage[] }> {
  if (!items.length) return { value: new Map(), usage: [] };
  try {
    return await shorten(items);
  } catch (e) {
    if (e instanceof AiCallError) return { value: new Map(), usage: e.usage }; // includes a missing key
    throw e;
  }
}

type Style = FilledDocument["styles"][string];

/** shrink fully fixes an overflow: the value fits at the smallest size fit_text may use. */
const shrinkFits = (a: EngineAnalysis, p: AnalysisPlace, v: string, st: Style | undefined) =>
  !!p.capacity && !st?.fit && fillRatio(a, p, v, { ...st, fit: true }) <= 1;

/** wrap gives a clean result: the place can take a second line and the value needs no more than that. */
const wrapFits = (a: EngineAnalysis, p: AnalysisPlace, v: string, st: Style | undefined) =>
  !!p.wrappable && !st?.wrap && fillRatio(a, p, v, st) <= 2;

/** Places an extraPage fix shrinks: the longest values of the document. */
function longestPlaces(a: EngineAnalysis, d: FilledDocument): string[] {
  const ranked = a.places
    .map((p) => ({ id: p.id, r: fillRatio(a, p, d.values[p.id] ?? "", d.styles[p.id]) }))
    .filter((x) => x.r > 0)
    .sort((x, y) => y.r - x.r);
  return ranked
    .filter((x, i) => i === 0 || x.r >= 0.6)
    .slice(0, 4)
    .map((x) => x.id);
}

/** What shorten would rewrite for this issue: the place's value when it is longer than one line. */
function shortenItem(a: EngineAnalysis, issue: Issue, d: FilledDocument, id: string): ShortenItem | null {
  if (issue.type !== "overflow" && issue.type !== "extraPage") return null;
  const p = a.places.find((x) => x.id === issue.placeId);
  const v = d.values[issue.placeId] ?? "";
  if (!p?.capacity || !v.trim() || fillRatio(a, p, v, d.styles[p.id]) <= 1) return null;
  return { id, label: p.label, value: v, max: p.capacity };
}

/**
 * The fixes that would really work for `issue`, least destructive first: shrink (smaller text, same layout),
 * wrap (a second line where that is clean), shorten (AI rewording, in `value`). Empty for issues only a person
 * can fix (missing, duplicate).
 */
export async function suggestFixes(issue: Issue, d: FilledDocument, a: EngineAnalysis): Promise<WithUsage<FixSuggestion[]>> {
  const out: FixSuggestion[] = [];
  const p = a.places.find((x) => x.id === issue.placeId);
  const v = d.values[issue.placeId] ?? "";
  const st = d.styles[issue.placeId];
  if (issue.type === "overflow" && p && v) {
    if (shrinkFits(a, p, v, st)) out.push({ kind: "shrink" });
    if (wrapFits(a, p, v, st)) out.push({ kind: "wrap" });
  } else if (issue.type === "extraPage") {
    if (longestPlaces(a, d).some((id) => !d.styles[id]?.fit)) out.push({ kind: "shrink" });
  } else return { value: [], usage: [] };
  const item = shortenItem(a, issue, d, "S1");
  const r = await tryShorten(item ? [item] : []);
  const short = r.value.get("S1");
  if (short && short !== v.replace(/\s+/g, " ").trim()) out.push({ kind: "shorten", value: short });
  return { value: out, usage: r.usage };
}

/**
 * "Fix with AI". Without `fix`: overflow -> fit_text, plus AI shortening when even the smallest size is not
 * enough; extraPage -> fit_text on the longest values. With `fix`, only that kind: shrink -> fit_text;
 * wrap -> set_style { wrap } where the place can wrap; shorten -> set_value (`fix.value` as is for a single
 * issue, else AI). Issues the kind cannot apply to are skipped; missing/duplicate never get ops.
 */
export async function fixIssues(issues: Issue[], documents: FilledDocument[], analysis: EngineAnalysis, fix?: FixSuggestion): Promise<WithUsage<EditOp[]>> {
  const docs = new Map(documents.map((d) => [d.id, d]));
  const places = new Map(analysis.places.map((p) => [p.id, p]));
  const byDoc = (m: Map<string, Set<string>>, docId: string, placeId: string) => {
    const s = m.get(docId) ?? new Set<string>();
    s.add(placeId);
    m.set(docId, s);
  };
  const fitByDoc = new Map<string, Set<string>>();
  const wrapByDoc = new Map<string, Set<string>>();
  const fit = (docId: string, placeId: string) => byDoc(fitByDoc, docId, placeId);
  const toShorten: (ShortenItem & { docId: string; placeId: string })[] = [];
  const ops: EditOp[] = [];
  const kind = fix?.kind;

  if (kind === "shorten" && fix?.value?.trim() && issues.length === 1) {
    const [issue] = issues;
    if (docs.has(issue.documentId) && places.has(issue.placeId) && (issue.type === "overflow" || issue.type === "extraPage"))
      ops.push({ op: "set_value", placeId: issue.placeId, documentId: issue.documentId, value: fix.value.replace(/\s+/g, " ").trim() });
    return { value: ops, usage: [] };
  }

  for (const issue of issues) {
    const d = docs.get(issue.documentId);
    if (!d) continue;
    if (kind === "shorten") {
      const it = shortenItem(analysis, issue, d, `S${toShorten.length + 1}`);
      if (it && !toShorten.some((x) => x.docId === d.id && x.placeId === issue.placeId)) toShorten.push({ ...it, docId: d.id, placeId: issue.placeId });
    } else if (issue.type === "overflow") {
      const p = places.get(issue.placeId);
      const v = d.values[issue.placeId] ?? "";
      if (!p || !v) continue;
      if (kind === "wrap") {
        if (p.wrappable) byDoc(wrapByDoc, d.id, p.id);
        continue;
      }
      fit(d.id, p.id);
      if (kind === "shrink") continue;
      const ratio = fillRatio(analysis, p, v, { ...d.styles[p.id], fit: true });
      if (ratio > 1 && p.capacity && !toShorten.some((x) => x.docId === d.id && x.placeId === p.id))
        toShorten.push({ id: `S${toShorten.length + 1}`, docId: d.id, placeId: p.id, label: p.label, value: v, max: p.capacity });
    } else if (issue.type === "extraPage" && kind !== "wrap") {
      const pick = longestPlaces(analysis, d);
      for (const id of pick) fit(d.id, id);
      if (!pick.length && places.has(issue.placeId)) fit(d.id, issue.placeId);
    }
  }

  for (const [docId, ps] of fitByDoc) ops.push({ op: "fit_text", placeIds: [...ps], documentIds: [docId] });
  for (const [docId, ps] of wrapByDoc) ops.push({ op: "set_style", placeIds: [...ps], documentIds: [docId], style: { wrap: true } });
  // no fix chosen: an AI failure leaves the issue for the teacher; the fit_text ops still help
  const r = await tryShorten(toShorten);
  for (const it of toShorten) {
    const s = r.value.get(it.id);
    if (s) ops.push({ op: "set_value", placeId: it.placeId, documentId: it.docId, value: s });
  }
  return { value: ops, usage: r.usage };
}

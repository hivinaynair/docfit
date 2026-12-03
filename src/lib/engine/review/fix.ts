/**
 * "Fix with AI": overflow -> fit_text first, then AI shortening (set_value) when even the smallest
 * allowed size is not enough; extraPage -> fit_text on the longest values; missing/duplicate -> nothing.
 */
import { z } from "zod";
import type { FilledDocument, Issue } from "@/lib/project/types";
import { AiCallError, callAi, checkIds } from "../ai/call";
import type { AiUsage, EditOp, WithUsage } from "../contract";
import type { EngineAnalysis } from "../template/analysis";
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

export async function fixIssues(issues: Issue[], documents: FilledDocument[], analysis: EngineAnalysis): Promise<WithUsage<EditOp[]>> {
  const docs = new Map(documents.map((d) => [d.id, d]));
  const places = new Map(analysis.places.map((p) => [p.id, p]));
  const fitByDoc = new Map<string, Set<string>>();
  const fit = (docId: string, placeId: string) => {
    const s = fitByDoc.get(docId) ?? new Set<string>();
    s.add(placeId);
    fitByDoc.set(docId, s);
  };
  const toShorten: (ShortenItem & { docId: string; placeId: string })[] = [];

  for (const issue of issues) {
    const d = docs.get(issue.documentId);
    if (!d) continue;
    if (issue.type === "overflow") {
      const p = places.get(issue.placeId);
      const v = d.values[issue.placeId] ?? "";
      if (!p || !v) continue;
      fit(d.id, p.id);
      const ratio = fillRatio(analysis, p, v, { ...d.styles[p.id], fit: true });
      if (ratio > 1 && p.capacity && !toShorten.some((x) => x.docId === d.id && x.placeId === p.id))
        toShorten.push({ id: `S${toShorten.length + 1}`, docId: d.id, placeId: p.id, label: p.label, value: v, max: p.capacity });
    } else if (issue.type === "extraPage") {
      const ranked = analysis.places
        .map((p) => ({ id: p.id, r: fillRatio(analysis, p, d.values[p.id] ?? "", d.styles[p.id]) }))
        .filter((x) => x.r > 0)
        .sort((a, b) => b.r - a.r);
      const pick = ranked.filter((x, i) => i === 0 || x.r >= 0.6).slice(0, 4);
      for (const x of pick) fit(d.id, x.id);
      if (!pick.length && places.has(issue.placeId)) fit(d.id, issue.placeId);
    }
  }

  const ops: EditOp[] = [...fitByDoc].map(([docId, ps]) => ({ op: "fit_text" as const, placeIds: [...ps], documentIds: [docId] }));
  let usage: AiUsage[] = [];
  if (toShorten.length) {
    try {
      const r = await shorten(toShorten);
      usage = r.usage;
      for (const it of toShorten) {
        const s = r.value.get(it.id);
        if (s) ops.push({ op: "set_value", placeId: it.placeId, documentId: it.docId, value: s });
      }
    } catch (e) {
      if (!(e instanceof AiCallError)) throw e;
      usage = e.usage; // leave the issue for the teacher; the fit_text ops still help
    }
  }
  return { value: ops, usage };
}

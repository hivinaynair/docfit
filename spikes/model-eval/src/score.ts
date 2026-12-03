/** Ground truth loading, truth->candidate alignment and scoring. */
import { readFileSync } from "node:fs";
import type { Internal } from "./detect.ts";
import type { Place } from "./label.ts";
import type { Match } from "./match.ts";

export interface TruthPlace {
  id: string;
  anchor: string;
  existing_text: string | null;
  action: "fill" | "leave";
  kind: string;
  label_keywords: string[];
  column: string | string[] | null;
}
export interface Truth {
  template: string;
  description?: string;
  places: TruthPlace[];
  must_not_mark: string[];
}

export const loadTruth = (path: string): Truth => JSON.parse(readFileSync(path, "utf8"));

const normChars = (s: string) =>
  s
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ");
export const norm = (s: string) => normChars(s).replace(/\s+/g, " ").trim().toLowerCase();

/** whitespace-collapsed, lower-cased view of `plain` with a map back to original offsets */
function normalizedWithMap(plain: string) {
  let out = "";
  const map: number[] = [];
  let prevSpace = false;
  const src = normChars(plain);
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      if (prevSpace) continue;
      prevSpace = true;
      out += " ";
    } else {
      prevSpace = false;
      out += ch.toLowerCase();
    }
    map.push(i);
  }
  map.push(src.length);
  return { text: out, map };
}

export interface Alignment {
  truthId: string;
  candId: string | null;
  how: "existing_text" | "anchor_contains" | "anchor_next" | "none";
  note?: string;
}

const MAX_GAP = 60;

export function align(truth: Truth, plain: string, cands: Internal[]): Alignment[] {
  const { text: N, map } = normalizedWithMap(plain);
  const sorted = [...cands].sort((a, b) => a.plainStart! - b.plainStart!);
  return truth.places.map((tp) => {
    const a = norm(tp.anchor);
    let idx = N.indexOf(a);
    let note: string | undefined;
    if (idx >= 0 && N.indexOf(a, idx + 1) >= 0) note = "anchor not unique (first used)";
    const aStart = idx >= 0 ? map[idx] : -1;
    const aEnd = idx >= 0 ? map[idx + a.length - 1] + 1 : -1;
    if (tp.existing_text) {
      const want = norm(tp.existing_text);
      const hits = sorted.filter((c) => norm(c.text) === want || (want.length >= 4 && norm(c.text).includes(want)));
      if (hits.length) {
        const after = aEnd >= 0 ? hits.find((c) => c.plainStart! >= aEnd - 1) : undefined;
        return { truthId: tp.id, candId: (after ?? hits[0]).id!, how: "existing_text", note };
      }
    }
    if (idx < 0) return { truthId: tp.id, candId: null, how: "none", note: "anchor not found in document text" };
    // header-row / label-cell layouts: prefer a nearby candidate whose detector hint is this anchor
    const bare = (x: string) => norm(x).replace(/[\s:–\-.]+$/, "");
    const ab = bare(tp.anchor);
    const byHint = sorted.find((c) => c.hint && c.plainStart! >= aStart && c.plainStart! - aEnd <= 400 && (bare(c.hint) === ab || (ab.length >= 4 && bare(c.hint).endsWith(ab))));
    if (byHint && !sorted.some((c) => c.plainStart! <= aStart && c.plainEnd! >= aEnd && c.plainEnd! > c.plainStart!)) return { truthId: tp.id, candId: byHint.id!, how: "anchor_next", note };
    const containing = sorted.find((c) => c.plainStart! <= aStart && c.plainEnd! >= aEnd && c.plainEnd! > c.plainStart!);
    if (containing) return { truthId: tp.id, candId: containing.id!, how: "anchor_contains", note };
    const next = sorted.find((c) => c.plainStart! >= aEnd);
    if (next && next.plainStart! - aEnd <= MAX_GAP) return { truthId: tp.id, candId: next.id!, how: "anchor_next", note };
    return { truthId: tp.id, candId: null, how: "none", note: next ? `nearest candidate ${next.id} is ${next.plainStart! - aEnd} chars after anchor` : "no candidate after anchor" };
  });
}

// ---------------------------------------------------------------- labelling metrics
const LEAVE_KINDS = new Set(["signature", "photo", "office_use"]);

export interface LabelScore {
  truthPlaces: number;
  aligned: number;
  actionCorrect: number;
  actionAcc: number | null;
  labelTotal: number;
  labelCorrect: number;
  labelAcc: number | null;
  leaveTotal: number;
  leaveCorrect: number;
  leaveRecall: number | null;
  falseFillsMustNot: number;
  falseFillsUnaligned: number;
  falseFills: number;
  missingIds: number;
  details: { truthId: string; candId: string | null; predicted?: Pick<Place, "action" | "kind" | "label">; actionOk?: boolean; labelOk?: boolean }[];
  falseFillIds: string[];
}

export function scoreLabels(truth: Truth, alignment: Alignment[], cands: Internal[], places: Place[] | undefined): LabelScore {
  const byId = new Map((places ?? []).map((p) => [p.id, p]));
  let aligned = 0,
    actionCorrect = 0,
    labelTotal = 0,
    labelCorrect = 0,
    leaveTotal = 0,
    leaveCorrect = 0;
  const details: LabelScore["details"] = [];
  truth.places.forEach((tp, i) => {
    const al = alignment[i];
    if (!al.candId) {
      details.push({ truthId: tp.id, candId: null });
      return;
    }
    aligned++;
    const p = byId.get(al.candId);
    const actionOk = !!p && (p.action === tp.action || (tp.kind === "constant" && p.kind === "constant"));
    if (actionOk) actionCorrect++;
    let labelOk: boolean | undefined;
    if (tp.action === "fill") {
      labelTotal++;
      labelOk = !!p && p.action === "fill" && tp.label_keywords.some((k) => norm(p.label).includes(norm(k)));
      if (labelOk) labelCorrect++;
    }
    if (tp.action === "leave" && LEAVE_KINDS.has(tp.kind)) {
      leaveTotal++;
      if (p && p.action === "leave") leaveCorrect++;
    }
    details.push({ truthId: tp.id, candId: al.candId, predicted: p && { action: p.action, kind: p.kind, label: p.label }, actionOk, labelOk });
  });
  const alignedIds = new Set(alignment.map((a) => a.candId).filter(Boolean) as string[]);
  const mustNot = truth.must_not_mark.map(norm);
  let fMust = 0,
    fUn = 0;
  const falseFillIds: string[] = [];
  for (const c of cands) {
    if (alignedIds.has(c.id!)) continue;
    const p = byId.get(c.id!);
    if (!p || p.action !== "fill") continue;
    const t = norm(c.text);
    // re-printing the text that is already there as a constant changes nothing -> not a false fill
    if (p.kind === "constant" && t && (!p.constant_value || norm(p.constant_value) === t)) continue;
    if (t && mustNot.some((m) => t.includes(m) || m.includes(t))) fMust++;
    else fUn++;
    falseFillIds.push(c.id!);
  }
  const missingIds = cands.filter((c) => !byId.has(c.id!)).length;
  const ratio = (a: number, b: number) => (b ? a / b : null);
  return {
    truthPlaces: truth.places.length,
    aligned,
    actionCorrect,
    actionAcc: ratio(actionCorrect, aligned),
    labelTotal,
    labelCorrect,
    labelAcc: ratio(labelCorrect, labelTotal),
    leaveTotal,
    leaveCorrect,
    leaveRecall: ratio(leaveCorrect, leaveTotal),
    falseFillsMustNot: fMust,
    falseFillsUnaligned: fUn,
    falseFills: fMust + fUn,
    missingIds,
    details,
    falseFillIds,
  };
}

// ---------------------------------------------------------------- matching metrics
const hnorm = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");

export function matchTruthPlaces(truth: Truth) {
  return truth.places
    .filter((p) => p.action === "fill" && p.column !== null && p.column !== undefined)
    .map((p) => ({ id: p.id, label: p.anchor.replace(/\s*(:-|:|-|–)\s*$/, "").trim(), kind: p.kind, column: p.column! }));
}

export function matchCorrect(expected: string | string[], m: Match | undefined): boolean {
  if (!m) return false;
  const s = m.source;
  if (Array.isArray(expected)) {
    return s.type === "join" && s.columns.length === expected.length && s.columns.every((c, i) => hnorm(c) === hnorm(expected[i]));
  }
  if (expected.startsWith("CONSTANT:")) {
    const want = expected.slice("CONSTANT:".length);
    if (s.type === "constant") return !want || hnorm(s.text) === hnorm(want) || s.text === "";
    return !want && s.type === "none";
  }
  // a " + " separated truth string means a join
  if (expected.includes(" + ")) return matchCorrect(expected.split(" + ").map((x) => x.trim()), m);
  return s.type === "column" && hnorm(s.column) === hnorm(expected);
}

export interface MatchScore {
  total: number;
  correct: number;
  acc: number | null;
  lowConfidence: number;
  details: { id: string; expected: string | string[]; got?: Match["source"]; ok: boolean }[];
}

export function scoreMatches(expected: { id: string; column: string | string[] }[], matches: Match[] | undefined): MatchScore {
  const by = new Map((matches ?? []).map((m) => [m.place_id, m]));
  const details = expected.map((e) => {
    const m = by.get(e.id);
    return { id: e.id, expected: e.column, got: m?.source, ok: matchCorrect(e.column, m) };
  });
  const correct = details.filter((d) => d.ok).length;
  return {
    total: expected.length,
    correct,
    acc: expected.length ? correct / expected.length : null,
    lowConfidence: (matches ?? []).filter((m) => m.confidence === "low").length,
    details,
  };
}

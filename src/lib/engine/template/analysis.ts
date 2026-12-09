/**
 * The engine's private description of a template (stored by the platform as JSON).
 */
import type { Place, PlaceLook } from "@/lib/project/types";
import type { TemplateAnalysis } from "../contract";
import { steppedSize } from "../fill/fill";
import { DETECTOR_VERSION, type Candidate, type Rule } from "./detect";
import type { CandidateMetrics, Flow, ValueLook } from "./capacity";
import type { CandidateLabel, Kind } from "./label";

export interface AnalysisCandidate {
  id: string;
  rule: Rule;
  scope: "inline" | "cell";
  path: string;
  start?: number;
  end?: number;
  text: string;
  blank: boolean;
  hint?: string;
  action: "fill" | "leave";
  kind: Kind;
  label: string;
  constantValue?: string;
  capacity?: number;
  /** template font size of the value, half-points */
  sz?: number;
  font?: string;
  /** what a value too long for one line does here (absent: analysis from before detector 3) */
  flow?: Flow;
  /** how the value may wrap cleanly instead, when it can */
  wrap?: CandidateMetrics["wrap"];
  /** how the template prints a value here with no style chosen (absent: analysis from before this was stored) */
  look?: ValueLook;
  /** the place this candidate belongs to (fill candidates only) */
  placeId?: string;
}

export interface AnalysisPlace {
  id: string;
  label: string;
  kind: Kind;
  candidateIds: string[];
  capacity?: number;
  sz?: number;
  /** worst flow of its candidates (see AnalysisCandidate.flow) */
  flow?: Flow;
  /** the place may wrap cleanly (every candidate can) */
  wrappable?: boolean;
  /** the label text printed in the template next to the blank, when known */
  printedLabel?: string;
  constantValue?: string;
}

export interface EngineAnalysis extends TemplateAnalysis {
  version: 1;
  engine: "docfit";
  /** hash of word/document.xml the analysis was made from */
  fingerprint: string;
  /** candidate rules version the analysis was made with (absent: version 1); fill re-checks every candidate */
  detector?: number;
  pageSize: string;
  pageCount: number;
  candidates: AnalysisCandidate[];
  places: AnalysisPlace[];
  /** template text with candidate markers (no student data); used for chat context */
  rendered: string;
}

export function asEngineAnalysis(a: TemplateAnalysis): EngineAnalysis {
  const e = a as EngineAnalysis;
  if (!e || e.version !== 1 || e.engine !== "docfit" || !Array.isArray(e.candidates) || !Array.isArray(e.places))
    throw new Error("not a Docfit template analysis");
  return e;
}

const FLOW_RANK: Record<Flow, number> = { grows: 0, line: 1, clips: 2 };

const normPh = (s: string) => s.replace(/[\s{}[\]<>«»]+/g, " ").trim().toLowerCase();

/** Combine detector candidates, AI labels and capacity metrics into places. */
export function buildAnalysis(input: {
  fingerprint: string;
  pageSize: string;
  pageCount: number;
  candidates: Candidate[];
  labels: CandidateLabel[];
  metrics: Map<string, CandidateMetrics>;
  rendered: string;
}): EngineAnalysis {
  const labelById = new Map(input.labels.map((l) => [l.id, l]));
  const cands: AnalysisCandidate[] = input.candidates.map((c) => {
    const l = labelById.get(c.id);
    const m = input.metrics.get(c.id);
    return {
      id: c.id,
      rule: c.rule,
      scope: c.scope,
      path: c.path,
      start: c.start,
      end: c.end,
      text: c.text,
      blank: c.blank,
      hint: c.hint,
      action: l?.action ?? "leave",
      kind: l?.kind ?? "static",
      label: l?.label ?? c.hint ?? c.id,
      constantValue: l?.constantValue,
      capacity: m?.capacity,
      sz: m?.sz,
      font: m?.font,
      flow: m?.flow,
      wrap: m?.wrap,
      look: m?.look,
    };
  });
  const places: AnalysisPlace[] = [];
  const byPlaceholder = new Map<string, AnalysisPlace>();
  for (const c of cands) {
    if (c.action !== "fill") continue;
    // the same placeholder twice ("Dear {{Student Name}}") is one place
    const key = c.rule === "placeholder" ? normPh(c.text) : "";
    const existing = key ? byPlaceholder.get(key) : undefined;
    if (existing) {
      existing.candidateIds.push(c.id);
      if (c.capacity !== undefined) existing.capacity = Math.min(existing.capacity ?? c.capacity, c.capacity);
      if (c.flow && FLOW_RANK[c.flow] > FLOW_RANK[existing.flow ?? "grows"]) existing.flow = c.flow;
      existing.wrappable &&= !!c.wrap;
      c.placeId = existing.id;
      continue;
    }
    const p: AnalysisPlace = {
      id: c.id,
      label: c.label,
      kind: c.kind,
      candidateIds: [c.id],
      capacity: c.capacity,
      sz: c.sz,
      flow: c.flow,
      wrappable: !!c.wrap,
      printedLabel: c.hint,
      constantValue: c.constantValue,
    };
    c.placeId = p.id;
    places.push(p);
    if (key) byPlaceholder.set(key, p);
  }
  return {
    version: 1,
    engine: "docfit",
    fingerprint: input.fingerprint,
    detector: DETECTOR_VERSION,
    pageSize: input.pageSize,
    pageCount: input.pageCount,
    candidates: cands,
    places,
    rendered: input.rendered,
  };
}

/**
 * What a filled value looks like in each place with no style applied, for the edit toolbar. `sizes` are pt at
 * size steps −3..+3 (fill's steppedSize). Older analyses (no stored look) give sizes only.
 */
export function placeLooks(a: EngineAnalysis): Record<string, PlaceLook> {
  const cands = new Map(a.candidates.map((c) => [c.id, c]));
  const out: Record<string, PlaceLook> = {};
  for (const p of a.places) {
    const c = cands.get(p.candidateIds[0]);
    const sz = p.sz ?? c?.sz;
    const look: PlaceLook = {};
    if (c?.look) {
      if (c.look.font) look.font = c.look.font;
      look.bold = c.look.bold;
      look.italic = c.look.italic;
      look.underline = c.look.underline;
      if (c.look.align) look.align = c.look.align;
    }
    if (sz) look.sizes = [-3, -2, -1, 0, 1, 2, 3].map((step) => Math.round((steppedSize(sz, step) / 2) * 10) / 10);
    out[p.id] = look;
  }
  return out;
}

export function placesForTemplate(a: EngineAnalysis): Place[] {
  return a.places.map((p) => ({ id: p.id, label: p.label, capacity: p.capacity }));
}

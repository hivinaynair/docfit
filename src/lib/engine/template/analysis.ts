/**
 * The engine's private description of a template (stored by the platform as JSON).
 */
import type { Place } from "@/lib/project/types";
import type { TemplateAnalysis } from "../contract";
import { DETECTOR_VERSION, type Candidate, type Rule } from "./detect";
import type { CandidateMetrics } from "./capacity";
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

export function placesForTemplate(a: EngineAnalysis): Place[] {
  return a.places.map((p) => ({ id: p.id, label: p.label, capacity: p.capacity }));
}

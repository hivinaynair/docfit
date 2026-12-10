/** readTemplate: validate a .docx, find candidate blanks, measure them and label them with AI. */
import type { FileMeta, TemplateReadResult } from "@/lib/project/types";
import type { AiUsage, RenderDocx, WithUsage } from "../contract";
import { AiCallError } from "../ai/call";
import { descendantsW } from "../xml";
import { buildAnalysis, placesForTemplate, type EngineAnalysis } from "./analysis";
import { measureCandidates } from "./capacity";
import { type Analysis, type Table } from "./detect";
import { analyzePackage, fingerprint, openDocx, type PackageAnalysis } from "./docx";
import { heuristicLabels, labelCandidates, type CandidateLabel } from "./label";
import { pageGeometry } from "./layout";

/** Content problems that make the file unusable as a template (beyond the package checks). */
export function contentProblem(a: Analysis): "scan" | "looksLikeSpreadsheet" | null {
  const visible = a.plain.replace(/\s+/g, "");
  const images = descendantsW(a.body, "drawing").length + descendantsW(a.body, "pict").length;
  if (visible.length === 0) return "scan";
  // a picture with little text is a scanned page, unless that text has places ({{Name}} over a certificate background)
  if (images > 0 && visible.length < 40 && a.candidates.length === 0) return "scan";
  if (looksLikeSpreadsheet(a, visible.length)) return "looksLikeSpreadsheet";
  return null;
}

function looksLikeSpreadsheet(a: Analysis, visibleChars: number): boolean {
  const cellText = (t: Table, r: number, c: number) => {
    const cell = t.rows[r][c];
    return cell.el.textContent?.replace(/\s+/g, " ").trim() ?? "";
  };
  for (const t of a.tables) {
    const rows = t.rows.length;
    const cols = Math.max(0, ...t.rows.map((r) => r.length));
    if (rows < 9 || cols < 3) continue;
    let filled = 0;
    let total = 0;
    let chars = 0;
    for (let r = 1; r < rows; r++)
      for (let c = 0; c < t.rows[r].length; c++) {
        const txt = cellText(t, r, c);
        total++;
        if (txt) filled++;
        chars += txt.replace(/\s+/g, "").length;
      }
    const header = t.rows[0].map((_, c) => cellText(t, 0, c));
    const headerChars = header.join("").replace(/\s+/g, "").length;
    const share = (chars + headerChars) / Math.max(1, visibleChars);
    if (total > 0 && filled / total >= 0.7 && share >= 0.6 && header.filter(Boolean).length >= 3) return true;
  }
  return false;
}

export async function readTemplate(
  bytes: Uint8Array,
  file: FileMeta,
  render: RenderDocx,
): Promise<WithUsage<{ result: TemplateReadResult; analysis?: EngineAnalysis }>> {
  const problem = (p: Exclude<TemplateReadResult, { kind: "ok" }>["problem"]) => ({ value: { result: { kind: "problem" as const, problem: p } }, usage: [] as AiUsage[] });
  const opened = await openDocx(bytes, file.ext);
  if (!opened.ok) return problem(opened.problem);
  const { pkg } = opened;
  let pa: PackageAnalysis;
  try {
    pa = analyzePackage(pkg);
  } catch {
    return problem("readFailed");
  }
  const cp = contentProblem(pa.main);
  if (cp) return problem(cp);

  const page = pageGeometry(pa.main.body);
  const metrics = new Map(pa.all.flatMap(({ a }) => [...measureCandidates(a, pkg.styles, page)]));

  const renderP = render(bytes).then(
    (r) => r.pageCount,
    () => null,
  );
  let labels: CandidateLabel[];
  let usage: AiUsage[] = [];
  try {
    const r = await labelCandidates(pa.rendered, pa.candidates);
    labels = r.value;
    usage = r.usage;
  } catch (e) {
    if (!(e instanceof AiCallError)) throw e;
    // both models failed: fall back to the detector's own hints so the teacher can still continue
    usage = e.usage;
    labels = heuristicLabels(pa.candidates);
  }
  const pageCount = await renderP;
  if (pageCount === null) return { value: { result: { kind: "problem", problem: "readFailed" } }, usage };

  const analysis = buildAnalysis({
    fingerprint: fingerprint(pkg.documentXml),
    pageSize: page.size,
    pageCount,
    candidates: pa.candidates,
    labels,
    metrics,
    rendered: pa.rendered,
  });
  return {
    value: {
      result: { kind: "ok", template: { file, pageCount, pageSize: page.size, places: placesForTemplate(analysis) } },
      analysis,
    },
    usage,
  };
}


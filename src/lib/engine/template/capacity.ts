/**
 * Capacity estimate: how many characters of a typical value fit in each candidate place on one line,
 * from the available width (cell width, leader / underline length, tab stops, line slack) and the font.
 */
import type { Analysis, Internal, Para } from "./detect";
import {
  avgValueCharTw,
  cellContentWidth,
  nextTabStop,
  paraProps,
  runProps,
  textboxWidth,
  textWidthTw,
  type DocStyles,
  type PageGeometry,
  type RunProps,
} from "./layout";
import { W_NS, childW, descendantsW } from "../xml";

export interface CandidateMetrics {
  /** characters that fit on one line at the template font size */
  capacity: number;
  /** font size of the value, half-points */
  sz: number;
  font: string;
}

/** The run formatting a value written into this candidate takes (same choice as the filler). */
export function valueRunSource(c: Internal): { rPr: Element | null; p: Element | null; fromLabel?: boolean } {
  if (c.scope === "inline" && c.para) {
    const atoms = c.para.atoms;
    const inRange = atoms.find((a) => a.end > c.start && a.start < c.end);
    const before = [...atoms].reverse().find((a) => a.end <= c.start) ?? atoms[0];
    const run = inRange?.run ?? before?.run;
    return { rPr: run ? childW(run, "rPr") : childW(childW(c.para.el, "pPr"), "rPr"), p: c.para.el, fromLabel: !inRange };
  }
  const cell = c.cell!;
  const paras = descendantsW(cell.el, "p");
  const firstRun = descendantsW(cell.el, "r")[0];
  if (firstRun) return { rPr: childW(firstRun, "rPr"), p: paras[0] ?? null };
  const mark = childW(childW(paras[0], "pPr"), "rPr");
  if (mark && mark.firstChild) return { rPr: mark, p: paras[0] };
  const row = cell.table.rows[cell.row];
  const left = row.find((x) => x.col + x.span === cell.col);
  const above = cell.row > 0 ? cell.table.rows[0].find((x) => x.col <= cell.col && cell.col < x.col + x.span) : undefined;
  for (const src of [left, above]) {
    const r = src && (src.el.getElementsByTagNameNS(W_NS, "r")[0] as Element | undefined);
    if (r) return { rPr: childW(r, "rPr"), p: paras[0] ?? null, fromLabel: true };
  }
  return { rPr: null, p: paras[0] ?? null };
}

function boxWidthOf(para: Para, page: PageGeometry): number {
  if (para.cell) return cellContentWidth(para.cell.el, para.cell.col, para.cell.span, page.textWidthTw);
  if (para.textbox) return textboxWidth(para.el) ?? page.textWidthTw;
  return page.textWidthTw;
}

export function measureCandidates(a: Analysis, st: DocStyles, page: PageGeometry): Map<string, CandidateMetrics> {
  const out = new Map<string, CandidateMetrics>();
  for (const c of a.internals) {
    const src = valueRunSource(c);
    const props = runProps(st, src.rPr, src.p);
    const charTw = avgValueCharTw(props.sz, props.font);
    let avail: number;
    if (c.scope === "cell") {
      const cell = c.cell!;
      const w = cellContentWidth(cell.el, cell.col, cell.span, page.textWidthTw);
      const p = src.p ? paraProps(st, src.p) : { left: 0, right: 0, firstLine: 0 };
      avail = w - p.left - p.right - Math.max(0, p.firstLine);
    } else {
      avail = inlineAvailable(c, st, page);
    }
    out.set(c.id!, { capacity: Math.max(1, Math.floor(avail / charTw)), sz: props.sz, font: props.font });
  }
  return out;
}

function inlineAvailable(c: Internal, st: DocStyles, page: PageGeometry): number {
  const para = c.para!;
  const T = para.text;
  const pp = paraProps(st, para.el);
  const box = boxWidthOf(para, page);
  const right = box - pp.right;
  const lineStart = T.lastIndexOf("\n", Math.max(0, c.start - 1)) + 1;
  const nl = T.indexOf("\n", c.end);
  const lineEnd = nl < 0 ? T.length : nl;
  const propsCache = new Map<Element, RunProps>();
  const propsOf = (run: Element) => {
    let p = propsCache.get(run);
    if (!p) propsCache.set(run, (p = runProps(st, run, para.el)));
    return p;
  };

  const segmentWidth = (from: number, to: number) => {
    let w = 0;
    for (const at of para.atoms) {
      if (at.kind !== "t" || at.end <= from || at.start >= to) continue;
      const p = propsOf(at.run);
      w += textWidthTw(T.slice(Math.max(from, at.start), Math.min(to, at.end)), p.sz, p.font);
    }
    return w;
  };

  let x = pp.left + (lineStart === 0 ? pp.firstLine : 0);
  let xs = -1;
  let xe = -1;
  let followTab: number | undefined; // tab stop reached by a tab that follows the place before any visible text
  let followSeen = false;
  for (const at of para.atoms) {
    if (at.end <= lineStart || at.start >= lineEnd) continue;
    for (let i = Math.max(at.start, lineStart); i < Math.min(at.end, lineEnd); i++) {
      if (i === c.start && xs < 0) xs = x;
      if (i === c.end && xe < 0) xe = x;
      const ch = T[i];
      const inPlace = i >= c.start && i < c.end;
      if (at.kind === "tab") {
        const stop = nextTabStop(x, pp.tabs, st.defaultTab);
        const kind = pp.tabs.find((t) => t.pos === stop)?.val ?? "left";
        let target = stop;
        if (kind === "right" || kind === "end" || kind === "center") {
          // right/centre tabs align the following segment (up to the next tab or line end) at the stop
          const segEnd = (() => {
            const m = T.slice(i + 1, lineEnd).search(/\t/);
            return m < 0 ? lineEnd : i + 1 + m;
          })();
          const segW = segmentWidth(i + 1, segEnd);
          target = Math.max(x, kind === "center" ? stop - segW / 2 : stop - segW);
        }
        // only a tab stop the template set bounds the place: a value simply pushes a default tab stop on
        const customStop = pp.tabs.some((t) => t.pos === stop);
        if (i >= c.end && !followSeen && followTab === undefined && customStop) followTab = target;
        x = target;
        continue;
      }
      if (!inPlace && i >= c.end && !/\s/.test(ch)) followSeen = true;
      const p = propsOf(at.run);
      x += textWidthTw(ch, p.sz, p.font);
    }
  }
  if (xs < 0) xs = x;
  if (xe < 0) xe = x;
  const lineEndX = x;
  const gap = 60; // about 3 pt of breathing room
  if (followTab !== undefined) return Math.max(xe - xs, followTab - xs - gap);
  const own = xe - xs;
  if (lineEndX > right) {
    // the template's own text already wraps
    if (!followSeen) return Math.max(0, right - xs - gap); // the value runs to the end of the line
    // running text (a sentence): the value reflows with it, so up to a line is fine
    return Math.max(Math.min(own, right - xs), right - pp.left - gap);
  }
  const blanksOnLine = para.cands.filter((k) => k.start >= lineStart && k.end <= lineEnd).length || 1;
  const slack = right - lineEndX - gap;
  return own + Math.max(0, slack) / blanksOnLine;
}

/** Length of a value in "average characters" of the place's font `placeFont` (width-based, so narrow and
 *  combining characters count less). `font` is the font the value is written in, when another one was chosen. */
export function valueLength(value: string, font = "Times New Roman", placeFont = font): number {
  return textWidthTw(value, 20, font) / avgValueCharTw(20, placeFont);
}

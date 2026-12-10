/**
 * Capacity estimate: how many characters of a typical value fit in each candidate place on one line,
 * from the available width (cell width, leader / underline length, tab stops, line slack) and the font.
 */
import type { Analysis, Cell, Internal, Para } from "./detect";
import {
  avgValueCharTw,
  cellContentWidth,
  nextTabStop,
  paraAlign,
  paraProps,
  runProps,
  textboxWidth,
  sectionTextWidthTw,
  textWidthTw,
  type DocStyles,
  type PageGeometry,
  type RunProps,
} from "./layout";
import { W_NS, childW, descendantsW } from "../xml";

/**
 * What a value longer than its place does on the page:
 * - grows: it wraps inside a table cell whose row can grow (nothing is lost, not an issue);
 * - clips: it is cut off (exact row height, no-wrap cell, text box);
 * - line: it runs on in the line, pushing the text after it or past a drawn line (blanks, sentences, tabs).
 */
export type Flow = "grows" | "clips" | "line";

export interface CandidateMetrics {
  /** characters that fit on one line at the template font size */
  capacity: number;
  /** font size of the value, half-points */
  sz: number;
  font: string;
  flow: Flow;
  /**
   * Set when the value may wrap cleanly: for a "clips" cell, letting its row grow; for an inline place that ends
   * the first line of its paragraph, continuing under the value (`indent` = x of the value, `firstX` = x where
   * the paragraph's first line starts, twips from the text area's left edge).
   */
  wrap?: { kind: "row" } | { kind: "indent"; indent: number; firstX: number };
  look: ValueLook;
}

/** How the template itself prints a value written here, with no style chosen (see fill's run choice). */
export interface ValueLook {
  /** absent when no font is set anywhere the analysis can see (Word's own fallback) */
  font?: string;
  bold: boolean;
  italic: boolean;
  /** the value's own underline; not the line an underscore / underlined blank draws */
  underline: boolean;
  align?: "left" | "center" | "right";
}

function valueLook(c: Internal, st: DocStyles, src: ReturnType<typeof valueRunSource>, props: RunProps): ValueLook {
  // a value added after a label drops the label's own bold and underline (fill's dropBold / underline null)
  const afterLabel = c.scope === "cell" ? !!src.fromLabel : c.start === c.end;
  let own = props;
  if (afterLabel && src.rPr) {
    const bare = src.rPr.cloneNode(true) as Element;
    for (const n of ["b", "u"]) for (const el of Array.from(bare.getElementsByTagNameNS(W_NS, n))) bare.removeChild(el);
    own = runProps(st, bare, src.p);
  }
  const blankLine = c.rule === "leader" || c.rule === "underline";
  return {
    font: props.fontKnown ? props.font : undefined,
    bold: own.bold,
    italic: props.italic,
    underline: !blankLine && !(c.scope === "inline" && afterLabel) && own.underline,
    align: paraAlign(st, src.p),
  };
}

const onOff = (el: Element | null) => !!el && !["0", "false", "off"].includes(el.getAttributeNS(W_NS, "val") || "1");

/** The row height is fixed or the cell may not wrap: a longer value is cut off. */
function cellClips(cell: Cell): boolean {
  const tr = cell.el.parentNode as Element | null;
  const h = childW(childW(tr, "trPr"), "trHeight");
  return h?.getAttributeNS(W_NS, "hRule") === "exact" || onOff(childW(childW(cell.el, "tcPr"), "noWrap"));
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
  if (para.cell) return cellContentWidth(para.cell.el, para.cell.col, para.cell.span, sectionTextWidthTw(para.cell.el, page));
  if (para.textbox) return textboxWidth(para.el) ?? page.textWidthTw;
  return sectionTextWidthTw(para.el, page);
}

export function measureCandidates(a: Analysis, st: DocStyles, page: PageGeometry): Map<string, CandidateMetrics> {
  const out = new Map<string, CandidateMetrics>();
  for (const c of a.internals) {
    const src = valueRunSource(c);
    const props = runProps(st, src.rPr, src.p);
    const charTw = avgValueCharTw(props.sz, props.font);
    let avail: number;
    let flow: Flow;
    let wrap: CandidateMetrics["wrap"];
    const cell = c.cell ?? c.para?.cell;
    const clips = !!c.para?.textbox || (!!cell && cellClips(cell));
    if (c.scope === "cell") {
      const w = cellContentWidth(cell!.el, cell!.col, cell!.span, sectionTextWidthTw(cell!.el, page));
      const p = src.p ? paraProps(st, src.p) : { left: 0, right: 0, firstLine: 0 };
      avail = w - p.left - p.right - Math.max(0, p.firstLine);
      flow = clips ? "clips" : "grows";
    } else {
      const m = inlineAvailable(c, st, page);
      avail = m.avail;
      // a placeholder or "Label: value" that ends its paragraph in a cell that can grow just wraps in the cell
      const ownsCellLine = !!cell && m.endsParagraph && (c.rule === "placeholder" || c.rule === "label_colon");
      flow = clips ? "clips" : ownsCellLine ? "grows" : "line";
      // a value that ends a one-line paragraph can continue on a second line, under itself
      if (flow === "line" && m.endsParagraph && m.firstX !== undefined && !c.para?.textbox)
        wrap = { kind: "indent", indent: m.xs, firstX: m.firstX };
    }
    if (flow === "clips" && cell && !c.para?.textbox) wrap = { kind: "row" };
    out.set(c.id!, { capacity: Math.max(1, Math.floor(avail / charTw)), sz: props.sz, font: props.font, flow, wrap, look: valueLook(c, st, src, props) });
  }
  return out;
}

interface InlineMetrics {
  avail: number;
  /** x where the value starts */
  xs: number;
  /** x where the paragraph's first line starts, when the place is on that line */
  firstX?: number;
  /** nothing visible follows the place in its paragraph */
  endsParagraph: boolean;
}

function inlineAvailable(c: Internal, st: DocStyles, page: PageGeometry): InlineMetrics {
  const T = c.para!.text;
  const pp = paraProps(st, c.para!.el);
  return {
    ...inlineGeometry(c, st, page),
    firstX: T.lastIndexOf("\n", c.start - 1) < 0 ? pp.left + pp.firstLine : undefined,
    endsParagraph: T.slice(c.end).trim() === "",
  };
}

function inlineGeometry(c: Internal, st: DocStyles, page: PageGeometry): { avail: number; xs: number } {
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
  const done = (avail: number) => ({ avail, xs });
  if (followTab !== undefined) return done(Math.max(xe - xs, followTab - xs - gap));
  const own = xe - xs;
  if (lineEndX > right) {
    // the template's own text already wraps
    if (!followSeen) return done(Math.max(0, right - xs - gap)); // the value runs to the end of the line
    // running text (a sentence): the value reflows with it, so up to a line is fine
    return done(Math.max(Math.min(own, right - xs), right - pp.left - gap));
  }
  const blanksOnLine = para.cands.filter((k) => k.start >= lineStart && k.end <= lineEnd).length || 1;
  const slack = right - lineEndX - gap;
  return done(own + Math.max(0, slack) / blanksOnLine);
}

/** Length of a value in "average characters" of the place's font `placeFont` (width-based, so narrow and
 *  combining characters count less). `font` is the font the value is written in, when another one was chosen. */
export function valueLength(value: string, font = "Times New Roman", placeFont = font): number {
  return textWidthTw(value, 20, font) / avgValueCharTw(20, placeFont);
}

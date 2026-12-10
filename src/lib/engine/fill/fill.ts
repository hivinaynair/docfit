/**
 * Filling (no AI): write values into the detector's places in a copy of the template, keeping the
 * template's run formatting, and apply per-place text styles and label renames.
 */
import type { TextStyle } from "@/lib/project/types";
import type { AnalysisCandidate, EngineAnalysis } from "../template/analysis";
import { valueLength, valueRunSource } from "../template/capacity";
import { paragraphAtoms, type Atom, type Cell, type Internal } from "../template/detect";
import { analyzePackage, fingerprint, openDocx, readXmlPart } from "../template/docx";
import { runProps, textWidthTw, type DocStyles } from "../template/layout";
import {
  PPR_ORDER,
  RPR_ORDER,
  W_NS,
  XML_NS,
  childW,
  childrenW,
  ensureChildW,
  isW,
  parseXml,
  removeChildrenW,
  serializeXml,
  setWAttr,
  wAttr,
  wEl,
} from "../xml";

/** Font for values written in Devanagari; Word falls back to Mangal (declared as altName in fontTable). */
export const DEVANAGARI_FONT = "Noto Sans Devanagari";
export const DEVANAGARI_WORD_FALLBACK = "Mangal";
const DEVANAGARI_RE = /[ऀ-ॿ꣠-ꣿ]/;

/** `fit` never shrinks below this share of the template size. */
export const MIN_FIT_RATIO = 0.7;

const SIZE_LIST_PT = [6, 7, 8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 72];

/** Template size (half-points) moved `step` steps along Word's font size list. */
export function steppedSize(baseHalf: number, step: number | undefined): number {
  if (!step) return baseHalf;
  let pt = baseHalf / 2;
  for (let i = 0; i < Math.abs(step); i++) {
    if (step > 0) pt = SIZE_LIST_PT.find((s) => s > pt + 0.01) ?? pt + 4;
    else pt = [...SIZE_LIST_PT].reverse().find((s) => s < pt - 0.01) ?? Math.max(1, pt - 1);
  }
  return Math.round(pt * 2);
}

/** Final value size (half-points) after sizeStep and fit. */
export function valueSize(baseHalf: number, capacity: number | undefined, value: string, style: TextStyle | undefined, font?: string): number {
  let sz = steppedSize(baseHalf, style?.sizeStep);
  if (style?.fit && capacity) {
    const min = Math.max(2, Math.ceil(baseHalf * MIN_FIT_RATIO));
    const len = valueLength(value, style?.font ?? font, font);
    while (sz > min && len > (capacity * baseHalf) / sz) sz--;
  }
  return sz;
}

/** Whether `value` fits the place at the smallest size `fit` may use. */
export function fitsWhenShrunk(capacity: number, value: string, font?: string): boolean {
  return valueLength(value, font) <= capacity / MIN_FIT_RATIO;
}

interface RunMods {
  bold?: boolean;
  italic?: boolean;
  /** half-points */
  sz?: number;
  /** "keep" leaves underline as it is; a value sets it when the run is not underlined yet; null removes it */
  underline?: string | null;
  dropBold?: boolean;
  devanagari?: boolean;
  /** chosen font family (replaces the template's) */
  font?: string;
  /** "#rrggbb" */
  color?: string;
}

function setToggle(rPr: Element, name: string, on: boolean) {
  for (const n of [name, `${name}Cs`]) {
    const el = ensureChildW(rPr, n, RPR_ORDER);
    if (on) el.removeAttributeNS(W_NS, "val");
    else setWAttr(el, "val", "0");
  }
}

function buildRPr(doc: Document, src: Element | null, m: RunMods): Element {
  const rPr = src ? (src.cloneNode(true) as Element) : wEl(doc, "rPr");
  // paragraph-mark-only properties must not leak into a run
  for (const n of ["ins", "del", "moveFrom", "moveTo", "rPrChange"]) removeChildrenW(rPr, n);
  if (m.dropBold) {
    removeChildrenW(rPr, "b");
    removeChildrenW(rPr, "bCs");
  }
  if (m.underline === null) removeChildrenW(rPr, "u");
  else if (m.underline) {
    const u = childW(rPr, "u");
    const v = wAttr(u, "val");
    if (!u || v === "none" || v === "0") setWAttr(ensureChildW(rPr, "u", RPR_ORDER), "val", m.underline);
  }
  if (m.bold !== undefined) setToggle(rPr, "b", m.bold);
  if (m.italic !== undefined) setToggle(rPr, "i", m.italic);
  if (m.sz !== undefined) {
    setWAttr(ensureChildW(rPr, "sz", RPR_ORDER), "val", String(m.sz));
    setWAttr(ensureChildW(rPr, "szCs", RPR_ORDER), "val", String(m.sz));
  }
  if (m.font || m.devanagari) {
    const f = ensureChildW(rPr, "rFonts", RPR_ORDER);
    for (const a of ["asciiTheme", "hAnsiTheme", "cstheme", "eastAsiaTheme"]) f.removeAttributeNS(W_NS, a);
    // Latin text takes the chosen font; Devanagari always keeps a font that has its glyphs
    for (const a of ["ascii", "hAnsi", "eastAsia"]) if (m.font || a !== "eastAsia") setWAttr(f, a, m.font ?? DEVANAGARI_FONT);
    setWAttr(f, "cs", m.devanagari ? DEVANAGARI_FONT : m.font!);
    if (m.devanagari) {
      setWAttr(f, "hint", "cs");
      ensureChildW(rPr, "cs", RPR_ORDER);
    }
  }
  if (m.color) {
    const c = ensureChildW(rPr, "color", RPR_ORDER);
    for (const a of ["themeColor", "themeTint", "themeShade"]) c.removeAttributeNS(W_NS, a);
    setWAttr(c, "val", m.color.replace(/^#/, "").toUpperCase());
  }
  return rPr;
}

/** Characters XML 1.0 does not allow (pasted text can carry them); a vertical tab is Word's line break. */
const XML_ILLEGAL = /[\u0000-\u0008\u000c\u000e-\u001f\ufffe\uffff]/g;

function makeRun(doc: Document, text: string, rPr: Element | null, m: RunMods = {}): Element {
  const r = wEl(doc, "r");
  const props = buildRPr(doc, rPr, m);
  if (props.firstChild) r.appendChild(props);
  const clean = text.replace(/\u000b/g, "\n").replace(XML_ILLEGAL, "");
  for (const piece of clean.split(/(\t|\r?\n)/)) {
    if (piece === "") continue;
    if (piece === "\t") r.appendChild(wEl(doc, "tab"));
    else if (piece === "\n" || piece === "\r\n") r.appendChild(wEl(doc, "br"));
    else {
      const t = wEl(doc, "t");
      t.setAttributeNS(XML_NS, "xml:space", "preserve");
      t.appendChild(doc.createTextNode(piece));
      r.appendChild(t);
    }
  }
  return r;
}

/* ---------------------------------------------------------------- run surgery */

/** Move `node` and everything after it in `run` into a new run (same formatting) right after `run`. */
function splitRunBefore(run: Element, node: Node): Element {
  const r2 = run.cloneNode(false) as Element;
  const rPr = childW(run, "rPr");
  if (rPr) r2.appendChild(rPr.cloneNode(true));
  let n: Node | null = node;
  while (n) {
    const next: Node | null = n.nextSibling;
    r2.appendChild(n);
    n = next;
  }
  run.parentNode!.insertBefore(r2, run.nextSibling);
  return r2;
}

/** Make `pos` a run boundary in paragraph `p`. */
function splitAt(p: Element, pos: number): void {
  const { atoms } = paragraphAtoms(p);
  const inside = atoms.find((a) => a.start < pos && pos < a.end);
  if (inside) {
    if (inside.kind !== "t") return;
    const k = pos - inside.start;
    const text = inside.node.textContent ?? "";
    const t2 = wEl(p.ownerDocument!, "t");
    t2.setAttributeNS(XML_NS, "xml:space", "preserve");
    t2.appendChild(p.ownerDocument!.createTextNode(text.slice(k)));
    setText(inside.node, text.slice(0, k));
    inside.node.parentNode!.insertBefore(t2, inside.node.nextSibling);
    splitRunBefore(inside.run, t2);
    return;
  }
  const after = atoms.find((a) => a.start === pos);
  const before = [...atoms].reverse().find((a) => a.end === pos);
  if (after && before && after.run === before.run) splitRunBefore(after.run, after.node);
}

function setText(t: Element, text: string) {
  while (t.firstChild) t.removeChild(t.firstChild);
  t.appendChild(t.ownerDocument!.createTextNode(text));
  t.setAttributeNS(XML_NS, "xml:space", "preserve");
}

const hasContent = (run: Element) => {
  for (let c = run.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && !isW(c, "rPr")) return true;
  return false;
};

interface RangeSource {
  /** rPr of the first run inside the range (null when the range is empty or unformatted) */
  inRange: Element | null;
  /** rPr of the run right before the range */
  before: Element | null;
  atoms: Atom[];
}

const contains = (outer: Node, n: Node | null) => {
  for (; n; n = n.parentNode) if (n === outer) return true;
  return false;
};

/** Climb from `run` to the ancestor right under `p`, but stay inside a wrapper that also holds `keep`. */
function outerAnchor(p: Element, run: Element, keep: Element | undefined): Node {
  let n: Node = run;
  while (n.parentNode && n.parentNode !== p && !(keep && contains(n.parentNode, keep))) n = n.parentNode;
  return n;
}

/** The inline content control (w:sdt) that holds `n` inside paragraph `p`, if any. */
function sdtOf(p: Element, n: Node): Element | null {
  for (let x = n.parentNode; x && x !== p; x = x.parentNode) if (isW(x, "sdt")) return x as Element;
  return null;
}

/** A content control showing its placeholder: its run looks like the prompt (gray PlaceholderText), not like a value. */
function placeholderRPr(sdt: Element, rPr: Element | null): Element | null {
  const sdtPr = childW(sdt, "sdtPr");
  if (!childW(sdtPr, "showingPlcHdr")) return rPr;
  const own = childW(sdtPr, "rPr");
  if (own) return own.cloneNode(true) as Element;
  if (!rPr) return null;
  for (const st of childrenW(rPr, "rStyle")) if (wAttr(st, "val") === "PlaceholderText") rPr.removeChild(st);
  removeChildrenW(rPr, "color");
  return rPr;
}

/** The control now holds a real value: not the placeholder, and not bound to data Word would write back over it. */
function settleSdt(sdt: Element) {
  const sdtPr = childW(sdt, "sdtPr");
  if (!sdtPr) return;
  removeChildrenW(sdtPr, "showingPlcHdr");
  removeChildrenW(sdtPr, "dataBinding");
}

/** Replace [s, e) of a paragraph's text with new runs, where the replaced text was (same container). */
function replaceRange(p: Element, s: number, e: number, build: (src: RangeSource) => Element[]): void {
  splitAt(p, e);
  if (s !== e) splitAt(p, s);
  const { atoms } = paragraphAtoms(p);
  const removed = atoms.filter((a) => a.start >= s && a.end <= e && a.start < a.end);
  const lastBefore = [...atoms].reverse().find((a) => a.end <= s && !removed.includes(a));
  const firstAfter = atoms.find((a) => a.start >= e && !removed.includes(a));
  const sdt = removed[0] ? sdtOf(p, removed[0].run) : null;
  let inRange = removed[0] ? (childW(removed[0].run, "rPr")?.cloneNode(true) as Element | null) ?? null : null;
  if (sdt) inRange = placeholderRPr(sdt, inRange);
  const src: RangeSource = {
    inRange,
    before: lastBefore ? (childW(lastBefore.run, "rPr")?.cloneNode(true) as Element | null) ?? null : null,
    atoms: removed,
  };
  const runs = build(src);
  if (removed[0]) {
    // in place of the first removed run: inside the same content control, hyperlink or tracked change
    const at = removed[0].run;
    for (const r of runs) at.parentNode!.insertBefore(r, at);
    if (sdt && runs.length) settleSdt(sdt);
  } else if (lastBefore && lastBefore.run.parentNode) {
    // nothing replaced (value after "Label:"): next to the label, not inside the label's link or tracked change
    let anchor: Node = outerAnchor(p, lastBefore.run, firstAfter?.run);
    for (const r of runs) {
      anchor.parentNode!.insertBefore(r, anchor.nextSibling);
      anchor = r;
    }
  } else if (firstAfter && firstAfter.run.parentNode) {
    const at = outerAnchor(p, firstAfter.run, undefined);
    for (const r of runs) at.parentNode!.insertBefore(r, at);
  } else {
    for (const r of runs) p.appendChild(r);
  }
  for (const a of removed) {
    a.node.parentNode?.removeChild(a.node);
    if (!hasContent(a.run)) a.run.parentNode?.removeChild(a.run);
  }
}

function setJc(p: Element, align: "left" | "center" | "right") {
  const pPr = childW(p, "pPr") ?? p.insertBefore(wEl(p.ownerDocument!, "pPr"), p.firstChild);
  setWAttr(ensureChildW(pPr, "jc", PPR_ORDER), "val", align === "left" ? "left" : align);
}

/**
 * `style.wrap`: let a long value run onto a second line where the analysis found that clean: a fixed-height or
 * no-wrap cell's row may grow; a value ending a one-line paragraph continues under itself (hanging indent).
 */
function letWrap(c: Internal, meta: AnalysisCandidate) {
  const w = meta.wrap;
  if (w?.kind === "row") {
    const cell = c.cell ?? c.para?.cell;
    if (!cell) return;
    const h = childW(childW(cell.el.parentNode as Element, "trPr"), "trHeight");
    if (h?.getAttributeNS(W_NS, "hRule") === "exact") setWAttr(h, "hRule", "atLeast");
    const tcPr = childW(cell.el, "tcPr");
    const noWrap = childW(tcPr, "noWrap");
    if (noWrap) tcPr!.removeChild(noWrap);
  } else if (w?.kind === "indent" && c.para) {
    const p = c.para.el;
    const pPr = childW(p, "pPr") ?? p.insertBefore(wEl(p.ownerDocument!, "pPr"), p.firstChild);
    const ind = ensureChildW(pPr, "ind", PPR_ORDER);
    for (const a of ["start", "firstLine", "firstLineChars", "hangingChars", "leftChars", "startChars"]) ind.removeAttributeNS(W_NS, a);
    setWAttr(ind, "left", String(Math.round(w.indent)));
    setWAttr(ind, "hanging", String(Math.max(0, Math.round(w.indent - w.firstX))));
  }
}

/* ---------------------------------------------------------------- values */

interface Ctx {
  styles: DocStyles;
  devanagariUsed: boolean;
}

function styleMods(value: string, style: TextStyle | undefined, sz: number, base: number, ctx: Ctx): RunMods {
  const dev = DEVANAGARI_RE.test(value);
  if (dev) ctx.devanagariUsed = true;
  const mods: RunMods = { bold: style?.bold, italic: style?.italic, sz: sz !== base ? sz : undefined, devanagari: dev, font: style?.font, color: style?.color };
  if (style?.underline !== undefined) mods.underline = style.underline ? "single" : null;
  return mods;
}

/** The underline a place's own blank draws, unless the teacher chose underline on or off. */
const underlineOr = (mods: RunMods, own: string | null | undefined) => ("underline" in mods ? mods.underline : own);

/** Build the runs for an inline candidate (leader / underline / label_colon / placeholder). */
function inlineRuns(c: Internal, meta: AnalysisCandidate, value: string, style: TextStyle | undefined, ctx: Ctx, src: RangeSource): Element[] {
  const p = c.para!.el;
  const doc = p.ownerDocument!;
  const fromLabel = c.start === c.end;
  const rPr = fromLabel || !src.atoms.length ? src.before : src.inRange;
  const props = runProps(ctx.styles, rPr, p);
  const base = props.sz;
  const sz = valueSize(base, meta.capacity, value, style, props.font);
  const mods = styleMods(value, style, sz, base, ctx);
  const valueFont = style?.font ?? props.font;
  if (value === "") return [];
  // "Name:____" has no gap before the line: the value gets one, as after "Name:" (label_colon)
  const T = c.para!.text;
  const gap = () => makeRun(doc, " ", rPr, { underline: null });
  const needGap = (c.rule === "leader" || c.rule === "underline") && c.start > 0 && /[^\s(\[{"'“‘\/]/.test(T[c.start - 1]);

  if (c.rule === "leader") {
    const first = c.text.replace(/\s/g, "")[0];
    const lead = first === "_" || /[-–—]/.test(first) ? first : ".";
    const line = lead === "_" ? "single" : lead === "." ? "dotted" : "dash";
    const runs: Element[] = [makeRun(doc, value, rPr, { ...mods, underline: underlineOr(mods, line) })];
    const leaderW = textWidthTw(c.text, base, props.font);
    const valueW = textWidthTw(value, sz, valueFont);
    const charW = textWidthTw(lead, base, props.font);
    const n = Math.floor((leaderW - valueW) / charW) - 1;
    if (n >= 2) {
      const align = style?.align;
      const before = align === "right" ? n : align === "center" ? Math.floor(n / 2) : 0;
      if (before > 0) runs.unshift(makeRun(doc, lead.repeat(before), rPr));
      if (n - before > 0) runs.push(makeRun(doc, lead.repeat(n - before), rPr));
    }
    if (needGap) runs.unshift(gap());
    return runs;
  }
  if (c.rule === "underline") {
    const runs = [makeRun(doc, value, rPr, { ...mods, underline: underlineOr(mods, "single") })];
    const len = valueLength(value, valueFont, props.font) * (sz / base);
    if (meta.capacity && len < meta.capacity * 0.85) {
      if (c.text.includes("\t")) runs.push(makeRun(doc, "\t", rPr, { underline: "single" }));
      else {
        const spaceW = textWidthTw(" ", base, props.font);
        const n = Math.floor((textWidthTw(c.text, base, props.font) - textWidthTw(value, sz, valueFont)) / spaceW);
        if (n > 0) runs.push(makeRun(doc, " ".repeat(n), rPr, { underline: "single" }));
      }
    }
    if (needGap) runs.unshift(gap());
    return runs;
  }
  if (fromLabel) {
    const needSpace = c.start > 0 && !/\s/.test(T[c.start - 1]);
    return [makeRun(doc, (needSpace ? " " : "") + value, rPr, { ...mods, dropBold: style?.bold === undefined, underline: underlineOr(mods, null) })];
  }
  return [makeRun(doc, value, rPr, mods)];
}

function fillCell(cell: Cell, c: Internal, meta: AnalysisCandidate, value: string, style: TextStyle | undefined, ctx: Ctx) {
  const tc = cell.el;
  const src = valueRunSource(c);
  const rPr = src.rPr ? (src.rPr.cloneNode(true) as Element) : null;
  const props = runProps(ctx.styles, rPr, src.p);
  const sz = valueSize(props.sz, meta.capacity, value, style, props.font);
  const mods: RunMods = { ...styleMods(value, style, sz, props.sz, ctx), dropBold: src.fromLabel && style?.bold === undefined };
  const doc = tc.ownerDocument!;
  // block-level content controls hold the cell's paragraphs: unwrap them so their text is replaced too
  for (const sdt of childrenW(tc, "sdt")) {
    const content = childW(sdt, "sdtContent");
    if (content) while (content.firstChild) tc.insertBefore(content.firstChild, sdt);
    tc.removeChild(sdt);
  }
  const paras: Element[] = [];
  for (let n = tc.firstChild; n; n = n.nextSibling) if (isW(n, "p")) paras.push(n as Element);
  let p = paras[0];
  if (!p) p = tc.appendChild(wEl(doc, "p")) as Element;
  for (const extra of paras.slice(1)) tc.removeChild(extra);
  for (const ch of Array.from(p.childNodes)) if (!isW(ch, "pPr")) p.removeChild(ch);
  if (value !== "") p.appendChild(makeRun(doc, value, rPr, mods));
  if (style?.align) setJc(p, style.align);
  // a cell must end with a paragraph (a nested table left in it would otherwise end it)
  let last = tc.lastChild;
  while (last && last.nodeType !== 1) last = last.previousSibling;
  if (isW(last, "tbl")) tc.appendChild(wEl(doc, "p"));
}

/* ---------------------------------------------------------------- labels */

function labelRange(text: string, hint: string, before: number): [number, number] | null {
  const words = hint.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length || !words[0]) return null;
  const re = new RegExp(words.join("\\s+"), "g");
  let hit: [number, number] | null = null;
  for (const m of text.matchAll(re)) if (m.index! + m[0].length <= before) hit = [m.index!, m.index! + m[0].length];
  return hit;
}

/* ---------------------------------------------------------------- main */

export interface FillInput {
  templateDocx: Uint8Array;
  analysis: EngineAnalysis;
  values: Record<string, string>;
  styles: Record<string, TextStyle>;
  labels: Record<string, string>;
}

export async function fillDocument(input: FillInput): Promise<Uint8Array> {
  const opened = await openDocx(input.templateDocx);
  if (!opened.ok) throw new Error(`template cannot be opened: ${opened.detail}`);
  const { pkg } = opened;
  if (fingerprint(pkg.documentXml) !== input.analysis.fingerprint) throw new Error("template does not match its analysis");
  const pa = analyzePackage(pkg);
  const internals = new Map(pa.internals.map((c) => [c.id!, c]));
  const meta = new Map(input.analysis.candidates.map((c) => [c.id, c]));
  // candidate ids are positional: an analysis made by other detector rules must not write into other places
  for (const place of input.analysis.places)
    for (const cid of place.candidateIds) {
      const c = internals.get(cid);
      const m = meta.get(cid);
      if (!c || !m) throw new Error(`candidate ${cid} not found in template`);
      if (!sameCandidate(c, m)) throw new Error(`template analysis is out of date (candidate ${cid} moved); read the template again`);
    }
  for (const { a } of pa.all) unwrapMergeFields(a.doc);
  const ctx: Ctx = { styles: pkg.styles, devanagariUsed: false };

  type Edit = { start: number; end: number; build: (src: RangeSource) => Element[] };
  const paraEdits = new Map<Element, Edit[]>();
  const addEdit = (p: Element, e: Edit) => {
    const l = paraEdits.get(p) ?? [];
    l.push(e);
    paraEdits.set(p, l);
  };

  for (const place of input.analysis.places) {
    const raw = input.values[place.id];
    const value = (raw ?? "").replace(/\r\n?/g, "\n");
    const style = input.styles[place.id];
    for (const cid of place.candidateIds) {
      const c = internals.get(cid)!;
      const m = meta.get(cid)!;
      if (value === "" && c.blank) continue; // keep the blank line for handwriting
      if (style?.wrap && value !== "") letWrap(c, m);
      if (c.scope === "cell") {
        fillCell(c.cell!, c, m, value, style, ctx);
        continue;
      }
      addEdit(c.para!.el, { start: c.start, end: c.end, build: (src) => inlineRuns(c, m, value, style, ctx, src) });
      if (style?.align && c.para!.text.slice(0, c.start).trim() === "" && c.para!.text.slice(c.end).trim() === "" && c.rule !== "leader")
        setJc(c.para!.el, style.align);
    }
  }

  // label renames ("Std" -> "Class")
  for (const [placeId, newLabel] of Object.entries(input.labels ?? {})) {
    const place = input.analysis.places.find((p) => p.id === placeId);
    const label = newLabel.replace(/\s+/g, " ").trim();
    if (!place || !label || !place.printedLabel) continue;
    const c = internals.get(place.candidateIds[0]);
    if (!c) continue;
    const dev = DEVANAGARI_RE.test(label);
    if (dev) ctx.devanagariUsed = true;
    const buildIn = (p: Element) => (src: RangeSource) => [makeRun(p.ownerDocument!, label, src.inRange, { devanagari: dev })];
    if (c.scope === "inline" && c.para) {
      const r = labelRange(c.para.text, place.printedLabel, c.start);
      if (r) {
        addEdit(c.para.el, { start: r[0], end: r[1], build: buildIn(c.para.el) });
        continue;
      }
    }
    // label in the cell to the left, or in the header cell above
    const cell = c.cell ?? c.para?.cell;
    if (!cell) continue;
    const row = cell.table.rows[cell.row];
    const left = row.find((x) => x.col + x.span === cell.col);
    const above = cell.row > 0 ? cell.table.rows[0].find((x) => x.col <= cell.col && cell.col < x.col + x.span) : undefined;
    let done = false;
    for (const src of [left, above]) {
      if (!src || done) continue;
      for (let n = src.el.firstChild; n && !done; n = n.nextSibling) {
        if (!isW(n, "p")) continue;
        const { text } = paragraphAtoms(n as Element);
        const r = labelRange(text, place.printedLabel, text.length);
        if (r) {
          addEdit(n as Element, { start: r[0], end: r[1], build: buildIn(n as Element) });
          done = true;
        }
      }
    }
  }

  for (const [p, edits] of paraEdits) {
    edits.sort((x, y) => y.start - x.start || y.end - x.end);
    let floor = Infinity;
    for (const e of edits) {
      if (e.end > floor) continue; // overlapping edits: keep the later one
      replaceRange(p, e.start, e.end, e.build);
      floor = e.start;
    }
  }

  for (const { name, a } of pa.all) pkg.zip.file(name, serializeXml(a.doc));
  await dropMailMerge(pkg.zip);
  if (ctx.devanagariUsed) await declareDevanagariFont(pkg.zip);
  return pkg.zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Same place as when the analysis was made (rule, position and current text). */
function sameCandidate(c: Internal, m: AnalysisCandidate): boolean {
  if (c.rule !== m.rule || c.scope !== m.scope || c.text !== m.text) return false;
  return c.scope === "cell" || (c.start === m.start && c.end === m.end);
}

/**
 * Turn MERGEFIELD fields into their plain result text. Otherwise the value written over the result is
 * thrown away when Word or LibreOffice updates the field, and the field name («Name») is printed instead.
 */
function unwrapMergeFields(doc: Document): void {
  const isMerge = (instr: string) => /^\s*MERGEFIELD\b/i.test(instr);
  const dropFrom = (el: Element) => {
    const run = el.parentNode as Element | null;
    run?.removeChild(el);
    if (run && isW(run, "r") && !hasContent(run)) run.parentNode?.removeChild(run);
  };
  for (const fs of Array.from(doc.getElementsByTagNameNS(W_NS, "fldSimple") as unknown as ArrayLike<Element>)) {
    if (!isMerge(wAttr(fs, "instr") ?? "")) continue;
    const parent = fs.parentNode!;
    while (fs.firstChild) parent.insertBefore(fs.firstChild, fs);
    parent.removeChild(fs);
  }
  // complex fields: begin, instrText…, separate, result runs, end
  const stack: { parts: Element[]; instr: string; result: boolean }[] = [];
  for (const el of Array.from(doc.getElementsByTagNameNS(W_NS, "*") as unknown as ArrayLike<Element>)) {
    if (el.localName === "instrText") {
      const f = stack[stack.length - 1];
      if (f) {
        f.instr += el.textContent ?? "";
        f.parts.push(el);
      }
    } else if (el.localName === "fldChar") {
      const t = wAttr(el, "fldCharType");
      if (t === "begin") stack.push({ parts: [el], instr: "", result: false });
      else if (stack.length) {
        const f = stack[stack.length - 1];
        f.parts.push(el);
        if (t === "separate") f.result = true;
        if (t === "end") {
          stack.pop();
          // a merge field inside another field's instruction (IF «Gender» = "M" ...) is part of that
          // field's code, not a place: unwrapping it would rewrite the code
          if (isMerge(f.instr) && stack.every((o) => o.result)) f.parts.forEach(dropFrom);
        }
      }
    }
  }
}

/** A mail-merge main document would make Word ask for its data source and merge again on open. */
async function dropMailMerge(zip: import("jszip")): Promise<void> {
  const f = zip.file("word/settings.xml");
  if (!f) return;
  const xml = await readXmlPart(f);
  if (!xml.includes("mailMerge")) return;
  const doc = parseXml(xml);
  for (const el of Array.from(doc.getElementsByTagNameNS(W_NS, "mailMerge") as unknown as ArrayLike<Element>)) el.parentNode?.removeChild(el);
  zip.file("word/settings.xml", serializeXml(doc));
}

/** Declare the Devanagari font in word/fontTable.xml with Mangal as Word's substitute. */
export async function declareDevanagariFont(zip: import("jszip")): Promise<void> {
  const f = zip.file("word/fontTable.xml");
  if (!f) return;
  const doc = parseXml(await readXmlPart(f));
  const root = doc.documentElement;
  for (let n = root.firstChild; n; n = n.nextSibling) if (isW(n, "font") && wAttr(n as Element, "name") === DEVANAGARI_FONT) return;
  const font = wEl(doc, "font");
  setWAttr(font, "name", DEVANAGARI_FONT);
  const add = (name: string, val: string) => {
    const el = wEl(doc, name);
    setWAttr(el, "val", val);
    font.appendChild(el);
  };
  add("altName", DEVANAGARI_WORD_FALLBACK);
  add("charset", "00");
  add("family", "swiss");
  add("pitch", "variable");
  root.appendChild(font);
  zip.file("word/fontTable.xml", serializeXml(doc));
}

/**
 * Filling (no AI): write values into the detector's places in a copy of the template, keeping the
 * template's run formatting, and apply per-place text styles and label renames.
 */
import type { TextStyle } from "@/lib/project/types";
import type { AnalysisCandidate, EngineAnalysis } from "../template/analysis";
import { valueLength, valueRunSource } from "../template/capacity";
import { analyzeXml, paragraphAtoms, type Atom, type Cell, type Internal } from "../template/detect";
import { fingerprint, openDocx } from "../template/docx";
import { runProps, textWidthTw, type DocStyles } from "../template/layout";
import {
  PPR_ORDER,
  RPR_ORDER,
  W_NS,
  XML_NS,
  childW,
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
    const len = valueLength(value, font);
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
  if (m.devanagari) {
    const f = ensureChildW(rPr, "rFonts", RPR_ORDER);
    for (const a of ["asciiTheme", "hAnsiTheme", "cstheme", "eastAsiaTheme"]) f.removeAttributeNS(W_NS, a);
    for (const a of ["ascii", "hAnsi", "cs"]) setWAttr(f, a, DEVANAGARI_FONT);
    setWAttr(f, "hint", "cs");
    ensureChildW(rPr, "cs", RPR_ORDER);
  }
  return rPr;
}

function makeRun(doc: Document, text: string, rPr: Element | null, m: RunMods = {}): Element {
  const r = wEl(doc, "r");
  const props = buildRPr(doc, rPr, m);
  if (props.firstChild) r.appendChild(props);
  for (const piece of text.split(/(\t|\r?\n)/)) {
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

/** Replace [s, e) of a paragraph's text with new runs. */
function replaceRange(p: Element, s: number, e: number, build: (src: RangeSource) => Element[]): void {
  splitAt(p, e);
  if (s !== e) splitAt(p, s);
  const { atoms } = paragraphAtoms(p);
  const removed = atoms.filter((a) => a.start >= s && a.end <= e && a.start < a.end);
  const lastBefore = [...atoms].reverse().find((a) => a.end <= s && !removed.includes(a));
  const firstAfter = atoms.find((a) => a.start >= e && !removed.includes(a));
  const src: RangeSource = {
    inRange: removed[0] ? (childW(removed[0].run, "rPr")?.cloneNode(true) as Element | null) ?? null : null,
    before: lastBefore ? (childW(lastBefore.run, "rPr")?.cloneNode(true) as Element | null) ?? null : null,
    atoms: removed,
  };
  const runs = build(src);
  for (const a of removed) {
    a.node.parentNode?.removeChild(a.node);
    if (!hasContent(a.run)) a.run.parentNode?.removeChild(a.run);
  }
  if (lastBefore && lastBefore.run.parentNode) {
    let anchor: Node = lastBefore.run;
    for (const r of runs) {
      anchor.parentNode!.insertBefore(r, anchor.nextSibling);
      anchor = r;
    }
  } else if (firstAfter && firstAfter.run.parentNode) {
    for (const r of runs) firstAfter.run.parentNode.insertBefore(r, firstAfter.run);
  } else {
    for (const r of runs) p.appendChild(r);
  }
}

function setJc(p: Element, align: "left" | "center" | "right") {
  const pPr = childW(p, "pPr") ?? p.insertBefore(wEl(p.ownerDocument!, "pPr"), p.firstChild);
  setWAttr(ensureChildW(pPr, "jc", PPR_ORDER), "val", align === "left" ? "left" : align);
}

/* ---------------------------------------------------------------- values */

interface Ctx {
  doc: Document;
  styles: DocStyles;
  devanagariUsed: boolean;
}

function styleMods(value: string, style: TextStyle | undefined, sz: number, base: number, ctx: Ctx): RunMods {
  const dev = DEVANAGARI_RE.test(value);
  if (dev) ctx.devanagariUsed = true;
  return { bold: style?.bold, italic: style?.italic, sz: sz !== base ? sz : undefined, devanagari: dev };
}

/** Build the runs for an inline candidate (leader / underline / label_colon / placeholder). */
function inlineRuns(c: Internal, meta: AnalysisCandidate, value: string, style: TextStyle | undefined, ctx: Ctx, src: RangeSource): Element[] {
  const p = c.para!.el;
  const doc = ctx.doc;
  const fromLabel = c.start === c.end;
  const rPr = fromLabel || !src.atoms.length ? src.before : src.inRange;
  const props = runProps(ctx.styles, rPr, p);
  const base = props.sz;
  const sz = valueSize(base, meta.capacity, value, style, props.font);
  const mods = styleMods(value, style, sz, base, ctx);
  if (value === "") return [];

  if (c.rule === "leader") {
    const lead = c.text.replace(/\s/g, "")[0] === "_" ? "_" : ".";
    const runs: Element[] = [makeRun(doc, value, rPr, { ...mods, underline: lead === "_" ? "single" : "dotted" })];
    const leaderW = textWidthTw(c.text, base, props.font);
    const valueW = textWidthTw(value, sz, props.font);
    const charW = textWidthTw(lead, base, props.font);
    const n = Math.floor((leaderW - valueW) / charW) - 1;
    if (n >= 2) {
      const align = style?.align;
      const before = align === "right" ? n : align === "center" ? Math.floor(n / 2) : 0;
      if (before > 0) runs.unshift(makeRun(doc, lead.repeat(before), rPr));
      if (n - before > 0) runs.push(makeRun(doc, lead.repeat(n - before), rPr));
    }
    return runs;
  }
  if (c.rule === "underline") {
    const runs = [makeRun(doc, value, rPr, { ...mods, underline: "single" })];
    const len = valueLength(value, props.font) * (sz / base);
    if (meta.capacity && len < meta.capacity * 0.85) {
      if (c.text.includes("\t")) runs.push(makeRun(doc, "\t", rPr, { underline: "single" }));
      else {
        const spaceW = textWidthTw(" ", base, props.font);
        const n = Math.floor((textWidthTw(c.text, base, props.font) - textWidthTw(value, sz, props.font)) / spaceW);
        if (n > 0) runs.push(makeRun(doc, " ".repeat(n), rPr, { underline: "single" }));
      }
    }
    return runs;
  }
  if (fromLabel) {
    const T = c.para!.text;
    const needSpace = c.start > 0 && !/\s/.test(T[c.start - 1]);
    return [makeRun(doc, (needSpace ? " " : "") + value, rPr, { ...mods, dropBold: style?.bold === undefined, underline: null })];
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
  const paras: Element[] = [];
  for (let n = tc.firstChild; n; n = n.nextSibling) if (isW(n, "p")) paras.push(n as Element);
  let p = paras[0];
  if (!p) p = tc.appendChild(wEl(ctx.doc, "p")) as Element;
  for (const extra of paras.slice(1)) tc.removeChild(extra);
  for (const ch of Array.from(p.childNodes)) if (!isW(ch, "pPr")) p.removeChild(ch);
  if (value !== "") p.appendChild(makeRun(ctx.doc, value, rPr, mods));
  if (style?.align) setJc(p, style.align);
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
  const a = analyzeXml(pkg.documentXml);
  const internals = new Map(a.internals.map((c) => [c.id!, c]));
  const meta = new Map(input.analysis.candidates.map((c) => [c.id, c]));
  const ctx: Ctx = { doc: a.doc, styles: pkg.styles, devanagariUsed: false };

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
      const c = internals.get(cid);
      const m = meta.get(cid);
      if (!c || !m) throw new Error(`candidate ${cid} not found in template`);
      if (value === "" && c.blank) continue; // keep the blank line for handwriting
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
    const build = (src: RangeSource) => [makeRun(ctx.doc, label, src.inRange, { devanagari: dev })];
    if (c.scope === "inline" && c.para) {
      const r = labelRange(c.para.text, place.printedLabel, c.start);
      if (r) {
        addEdit(c.para.el, { start: r[0], end: r[1], build });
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
          addEdit(n as Element, { start: r[0], end: r[1], build });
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

  pkg.zip.file("word/document.xml", serializeXml(a.doc));
  if (ctx.devanagariUsed) await declareDevanagariFont(pkg.zip);
  return pkg.zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Declare the Devanagari font in word/fontTable.xml with Mangal as Word's substitute. */
async function declareDevanagariFont(zip: import("jszip")): Promise<void> {
  const f = zip.file("word/fontTable.xml");
  if (!f) return;
  const doc = parseXml(await f.async("string"));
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

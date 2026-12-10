/**
 * Candidate detector: finds WHERE the blanks of a .docx template are.
 * Deterministic (no AI); operates directly on word/document.xml.
 * Ported from spikes/model-eval/src/detect.ts (rules 1–6, 100% recall on the sample templates).
 *
 *   analyzeXml(document.xml) -> candidates, the parsed DOM and internal node refs (used by fill)
 */
import { parseXml, W_NS, MC_NS } from "../xml";

// ---------------------------------------------------------------- types
export type Rule =
  | "leader" // 1: ___ or ....
  | "underline" // 2: underlined whitespace / tabs
  | "table_empty" // 3: empty cell right of a label
  | "table_header" // 3: empty cell under a header cell
  | "table_value" // 3: non-empty cell right of a label (pre-filled)
  | "label_colon" // 4: text (or nothing) after "Label:" / "Label :-" / "Label -"
  | "placeholder" // 5: {{x}} [x] <<x>> «x» MERGEFIELD
  | "box"; // 6: empty single-cell table / photo box / photo text box

export interface Candidate {
  id: string;
  rule: Rule;
  /** "inline" = char range inside one paragraph; "cell" = the whole content of one table cell */
  scope: "inline" | "cell";
  /** paragraph path (inline) or cell path (cell), e.g. "body/tbl[2]/tr[1]/tc[1]" */
  path: string;
  /** inline only: char offsets in the paragraph's logical text, and run index range */
  start?: number;
  end?: number;
  runs?: [number, number];
  /** current content of the place ('' for an empty cell / empty after label; the leader chars for leaders) */
  text: string;
  /** true when the place is visually empty (leader, underline, empty cell, nothing after the label) */
  blank: boolean;
  underlined: boolean;
  /** nearest label text (left cell / header / text before the colon) when known */
  hint?: string;
  context: { before: string; after: string };
}

export interface Atom {
  kind: "t" | "tab" | "br";
  text: string;
  start: number;
  end: number;
  run: Element;
  node: Element;
  runIndex: number;
  underline: boolean;
  field?: string; // merge field name if inside a MERGEFIELD result
  computed?: boolean; // inside the result of another field (DATE, PAGE, IF...): Word prints it, never a place
}

export interface Para {
  pi: number;
  path: string;
  el: Element;
  atoms: Atom[];
  runs: Element[];
  text: string;
  textbox: boolean;
  cell?: Cell;
  cands: Internal[];
}

export interface Cell {
  path: string;
  el: Element;
  row: number;
  col: number; // grid column
  span: number;
  vMerge: "restart" | "continue" | null;
  blocks: Block[];
  hasImage: boolean;
  table: Table;
}

export interface Table {
  path: string;
  el: Element;
  rows: Cell[][];
  cands: Internal[];
}

export type Block = { type: "p"; para: Para } | { type: "tbl"; table: Table };

export interface Internal {
  rule: Rule;
  scope: "inline" | "cell";
  para?: Para;
  cell?: Cell;
  start: number;
  end: number;
  /** for label_colon: the region the value may occupy (used for de-duplication) */
  regionStart?: number;
  regionEnd?: number;
  text: string;
  blank: boolean;
  underlined: boolean;
  hint?: string;
  id?: string;
  plainStart?: number;
  plainEnd?: number;
}

export interface Analysis {
  doc: Document;
  body: Element;
  blocks: Block[];
  paras: Para[];
  tables: Table[];
  internals: Internal[];
  candidates: Candidate[];
  rendered: string;
  plain: string;
}

// ---------------------------------------------------------------- helpers
function isW(n: Node | null, name: string): n is Element {
  return !!n && n.nodeType === 1 && (n as Element).localName === name && (n as Element).namespaceURI === W_NS;
}
function wAttr(el: Element | null | undefined, name: string): string | null {
  if (!el) return null;
  const v = el.getAttributeNS(W_NS, name);
  return v === "" && !el.hasAttributeNS(W_NS, name) ? null : v;
}
function childW(el: Element, name: string): Element | null {
  for (let c = el.firstChild; c; c = c.nextSibling) if (isW(c, name)) return c as Element;
  return null;
}
function childrenEls(el: Element): Element[] {
  const out: Element[] = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c as Element);
  return out;
}
function runUnderlined(run: Element): boolean {
  const rPr = childW(run, "rPr");
  const u = rPr && childW(rPr, "u");
  if (!u) return false;
  const v = wAttr(u, "val");
  return v !== "none" && v !== "0";
}
const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

const CONNECTORS = new Set(["of", "the", "&", "and", "/", "no.", "no", "in", "for", "to", "s/o", "d/o", "(in", "capital", "letters)"]);
const LABEL_WORDS =
  /^(name|student|candidate|pupil|class|section|div|division|roll|no\.?|number|date|birth|dob|father|mother|guardian|parent|seat|admission|adm|registration|reg|enrol+ment|school|exam|examination|centre|center|venue|subject|gender|sex|house|code|signature|stream|time|mobile|phone|contact|address|aadhar|aadhaar|apaar|pen|id|sr|serial|index|board|medium|category|caste|religion|blood|group|session|year|place|issue|uid|udise|grade|standard|std|batch|course|programme|program|day|reporting)$/i;

export function labelLike(s: string, maxWords = 8): boolean {
  const t = collapse(s).replace(/^(\(?[0-9ivx]{1,4}[.)]|\(?[a-h][.)])\s*/i, "");
  // bilingual labels ("वडिलांचे / पालकाचे नाव / Father’s Name") are long: count words without the "/" separators
  const words = t.split(" ").filter((w) => w !== "/" && w !== "|");
  const bilingual = /(?![A-Za-z\u00C0-\u024F])\p{L}/u.test(t) && /[A-Za-z]/.test(t);
  if (!t || t.length > (bilingual ? 90 : 60)) return false;
  // any script: 姓名, الاسم, Имя, Όνομα are labels too
  if (!/\p{L}/u.test(t)) return false;
  return words.length <= (bilingual ? maxWords + 6 : maxWords);
}

// ---------------------------------------------------------------- parsing
class Walker {
  paras: Para[] = [];
  tables: Table[] = [];

  walkContainer(el: Element, path: string, textbox = false, cell?: Cell): Block[] {
    const blocks: Block[] = [];
    let pIdx = 0;
    let tIdx = 0;
    for (const c of childrenEls(el)) {
      if (isW(c, "p")) {
        const { para, boxes } = this.paragraph(c, `${path}/p[${pIdx++}]`, textbox, cell);
        blocks.push({ type: "p", para });
        boxes.forEach((bx, k) => blocks.push(...this.walkContainer(bx, `${para.path}/txbx[${k}]`, true, cell)));
      } else if (isW(c, "tbl")) {
        blocks.push({ type: "tbl", table: this.table(c, `${path}/tbl[${tIdx++}]`) });
      } else if (isW(c, "sdt")) {
        const content = childW(c, "sdtContent");
        if (content) blocks.push(...this.walkContainer(content, path, textbox, cell));
      } else if (isW(c, "customXml") || isW(c, "footnote") || isW(c, "endnote")) {
        blocks.push(...this.walkContainer(c, path, textbox, cell));
      }
    }
    return blocks;
  }

  paragraph(p: Element, path: string, textbox: boolean, cell?: Cell) {
    const para: Para = { pi: this.paras.length, path, el: p, atoms: [], runs: [], text: "", textbox, cell, cands: [] };
    this.paras.push(para);
    const boxes: Element[] = [];
    let pos = 0;
    // complex fields, innermost last. Text shows only where every open field is in its result; only a
    // MERGEFIELD (or FORMTEXT) result is a place: DATE, PAGE, REF, IF... print computed text.
    const fields: { instr: string; result: boolean; name?: string }[] = [];

    const visitRun = (r: Element, simpleField?: string) => {
      const runIndex = para.runs.length;
      para.runs.push(r);
      const ul = runUnderlined(r);
      for (const c of childrenEls(r)) {
        const ln = c.localName;
        if (c.namespaceURI === W_NS) {
          if (ln === "fldChar") {
            const t = wAttr(c, "fldCharType");
            const f = fields[fields.length - 1];
            if (t === "begin") fields.push({ instr: "", result: false });
            else if (t === "separate" && f) {
              f.result = true;
              const m = /^\s*MERGEFIELD\s+"?([^\s"\\]+)/i.exec(f.instr);
              f.name = m ? m[1] : /^\s*FORMTEXT\b/i.test(f.instr) ? "" : undefined;
            } else if (t === "end") fields.pop();
            continue;
          }
          if (ln === "instrText") {
            const f = fields[fields.length - 1];
            if (f && !f.result) f.instr += c.textContent ?? "";
            continue;
          }
          if (!fields.every((f) => f.result)) {
            // instruction text (e.g. a nested field's result inside an IF's condition) is never printed
            if (ln === "drawing" || ln === "pict" || ln === "object") collectTextboxes(c, boxes);
            continue;
          }
          let text: string | null = null;
          let kind: Atom["kind"] = "t";
          if (ln === "t") text = c.textContent ?? "";
          else if (ln === "tab") {
            text = "\t";
            kind = "tab";
          } else if (ln === "br" || ln === "cr") {
            text = "\n";
            kind = "br";
          }
          else if (ln === "noBreakHyphen") text = "-";
          else if (ln === "drawing" || ln === "pict" || ln === "object") {
            collectTextboxes(c, boxes);
            continue;
          }
          if (text === null || text === "") continue;
          para.atoms.push({
            kind,
            text,
            start: pos,
            end: pos + text.length,
            run: r,
            node: c,
            runIndex,
            underline: ul,
            field: simpleField ?? fields[fields.length - 1]?.name,
            computed: simpleField === undefined && fields.length > 0 && fields[fields.length - 1].name === undefined ? true : undefined,
          });
          pos += text.length;
        } else if (c.namespaceURI === MC_NS && ln === "AlternateContent") {
          collectTextboxes(c, boxes);
        }
      }
    };

    const visit = (el: Element, simpleField?: string) => {
      for (const c of childrenEls(el)) {
        if (c.namespaceURI === MC_NS) {
          if (c.localName === "AlternateContent") {
            const choice = childrenEls(c).find((x) => x.localName === "Choice");
            if (choice) visit(choice, simpleField);
          }
          continue;
        }
        if (c.namespaceURI !== W_NS) continue;
        switch (c.localName) {
          case "r":
            visitRun(c, simpleField);
            break;
          case "fldSimple": {
            const instr = wAttr(c, "instr") ?? "";
            const m = /MERGEFIELD\s+"?([^\s"\\]+)/i.exec(instr);
            visit(c, m ? m[1] : simpleField);
            break;
          }
          case "hyperlink":
          case "ins":
          case "moveTo":
          case "smartTag":
          case "customXml":
          case "dir":
          case "bdo":
            visit(c, simpleField);
            break;
          case "sdt": {
            const content = childW(c, "sdtContent");
            if (content) visit(content, simpleField);
            break;
          }
          default:
            break; // pPr, del, moveFrom, bookmarks, proofErr...
        }
      }
    };
    visit(p);
    para.text = para.atoms.map((a) => a.text).join("");
    return { para, boxes };
  }

  table(tbl: Element, path: string): Table {
    const table: Table = { path, el: tbl, rows: [], cands: [] };
    this.tables.push(table);
    const rowEls: Element[] = [];
    const collectRows = (el: Element) => {
      for (const c of childrenEls(el)) {
        if (isW(c, "tr")) rowEls.push(c);
        else if (isW(c, "sdt")) {
          const sc = childW(c, "sdtContent");
          if (sc) collectRows(sc);
        }
      }
    };
    collectRows(tbl);
    rowEls.forEach((tr, ri) => {
      const row: Cell[] = [];
      const trPr = childW(tr, "trPr");
      let col = 0;
      const gb = trPr && childW(trPr, "gridBefore");
      if (gb) col += parseInt(wAttr(gb, "val") ?? "0", 10) || 0;
      const cellEls: Element[] = [];
      const collectCells = (el: Element) => {
        for (const c of childrenEls(el)) {
          if (isW(c, "tc")) cellEls.push(c);
          else if (isW(c, "sdt")) {
            const sc = childW(c, "sdtContent");
            if (sc) collectCells(sc);
          }
        }
      };
      collectCells(tr);
      cellEls.forEach((tc, ci) => {
        const tcPr = childW(tc, "tcPr");
        const gs = tcPr && childW(tcPr, "gridSpan");
        const span = gs ? parseInt(wAttr(gs, "val") ?? "1", 10) || 1 : 1;
        const vm = tcPr && childW(tcPr, "vMerge");
        const vMerge = vm ? (wAttr(vm, "val") === "restart" ? "restart" : "continue") : null;
        const cell: Cell = {
          path: `${path}/tr[${ri}]/tc[${ci}]`,
          el: tc,
          row: ri,
          col,
          span,
          vMerge,
          blocks: [],
          hasImage: tc.getElementsByTagNameNS(W_NS, "drawing").length > 0 || tc.getElementsByTagNameNS(W_NS, "pict").length > 0,
          table,
        };
        cell.blocks = this.walkContainer(tc, cell.path, false, cell);
        row.push(cell);
        col += span;
      });
      table.rows.push(row);
    });
    return table;
  }
}

function collectTextboxes(el: Element, out: Element[]) {
  // depth-first, skipping mc:Fallback (VML duplicate of the DrawingML text box)
  for (const c of childrenEls(el)) {
    if (c.namespaceURI === MC_NS && c.localName === "Fallback") continue;
    if (isW(c, "txbxContent")) {
      out.push(c);
      continue;
    }
    collectTextboxes(c, out);
  }
}

// ---------------------------------------------------------------- text helpers for cells
function cellText(cell: Cell): string {
  return blocksText(cell.blocks);
}
function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.type === "p" ? b.para.text : b.table.rows.map((r) => r.map(cellText).join(" | ")).join(" ; ")))
    .filter((s) => s.trim() !== "")
    .join(" / ");
}
function cellParas(cell: Cell): Para[] {
  const out: Para[] = [];
  const rec = (bs: Block[]) =>
    bs.forEach((b) => {
      if (b.type === "p") out.push(b.para);
      else b.table.rows.forEach((r) => r.forEach((c) => rec(c.blocks)));
    });
  rec(cell.blocks);
  return out;
}

// ---------------------------------------------------------------- inline rules
const PHOTO_RE = /(affix|paste|stick|attach)\b.*\bphoto|^\s*(passport\s+size\s+)?photo(graph)?\s*$/i;
/** short cell/box text that names a photo (any language) */
const isPhotoText = (t: string) => PHOTO_RE.test(t) || (t.length <= 60 && /\bphoto(graph)?\b|छायाचित्र|फोटो|फ़ोटो/i.test(t));

function inlineCandidates(para: Para): Internal[] {
  const T = para.text;
  const out: Internal[] = [];
  const atomsIn = (s: number, e: number) => para.atoms.filter((a) => a.end > s && a.start < e);
  const ulIn = (s: number, e: number) => {
    const as = atomsIn(s, e);
    return as.length > 0 && as.every((a) => a.underline);
  };
  const add = (rule: Rule, s: number, e: number, blank: boolean, extra: Partial<Internal> = {}) =>
    out.push({ rule, scope: "inline", para, start: s, end: e, text: T.slice(s, e), blank, underlined: ulIn(s, e) || (s === e && false), ...extra });

  // rule 6 (text box / paragraph that is just a photo instruction)
  if (para.textbox && isPhotoText(T.trim())) {
    const s = T.length - T.trimStart().length;
    add("box", s, T.trimEnd().length, false, { hint: "photo" });
    return out;
  }

  // rule 5: placeholders
  const phRe = /\{\{[^{}]{1,60}\}\}|<<[^<>]{1,60}>>|«[^«»]{1,60}»|\[[^\[\]\n]{1,60}\]/g;
  for (const m of T.matchAll(phRe)) add("placeholder", m.index!, m.index! + m[0].length, false);
  // merge fields (simple + complex) not already covered
  const fields = new Map<string, [number, number]>();
  para.atoms.forEach((a, i) => {
    if (a.field === undefined) return;
    // group consecutive atoms of the same field
    const key = `${a.field}#${firstOfField(para.atoms, i)}`;
    const cur = fields.get(key);
    fields.set(key, cur ? [cur[0], a.end] : [a.start, a.end]);
  });
  for (const [, [s, e]] of fields) add("placeholder", s, e, false);

  // rule 1: underscore leaders (date masks like __/__/____ merged) and dot leaders
  // date masks first (__/__/____, ..../..../........): one place, not one per segment
  for (const m of T.matchAll(/_{2,}(?:[ \t]*[\/\-.][ \t]*_{2,})+|_{3,}/g)) add("leader", m.index!, m.index! + m[0].length, true);
  // spaced underscores "_ _ _ _" and dash lines "----------" are blanks too
  // (a line of nothing but dashes is a divider drawn across the page, not a blank)
  const divider = !/[^-–—\s]/.test(T);
  for (const m of T.matchAll(/_(?: _){2,}|[-–—]{4,}/g)) if (m[0][0] === "_" || !divider) add("leader", m.index!, m.index! + m[0].length, true);
  for (const m of T.matchAll(/\.{2,}(?:[ \t]*[\/\-][ \t]*\.{2,})+/g)) add("leader", m.index!, m.index! + m[0].length, true);
  for (const m of T.matchAll(/[.…](?:[.… ]*[.…])?/g)) {
    let s = m.index!;
    let txt = m[0];
    // "No. ........" — the abbreviation dot belongs to the label, not to the leader
    const ab = /^\.( +)(?=[.…])/.exec(txt);
    if (ab && /\p{L}/u.test(T[s - 1] ?? "")) {
      s += ab[0].length;
      txt = txt.slice(ab[0].length);
    }
    const units = (txt.match(/\./g)?.length ?? 0) + 3 * (txt.match(/…/g)?.length ?? 0);
    if (units >= 3) add("leader", s, s + txt.length, true);
  }

  // rule 2: underlined whitespace / tabs
  let gs = -1;
  let ge = -1;
  const flush = () => {
    if (gs >= 0) {
      const txt = T.slice(gs, ge);
      if (txt.includes("\t") || txt.length >= 3) add("underline", gs, ge, true);
    }
    gs = ge = -1;
  };
  for (const a of para.atoms) {
    const ws = /^[\s\u00a0]+$/.test(a.text) && a.kind !== "br";
    if (a.underline && ws) {
      if (gs >= 0 && a.start === ge) ge = a.end;
      else {
        flush();
        gs = a.start;
        ge = a.end;
      }
    } else flush();
  }
  flush();

  // rule 4: text after "Label:" / "Label :-" / "Label -"
  labelColon(para, T, out);
  // a computed field's result is rewritten by Word when it updates the field
  return out.filter((c) => !atomsIn(c.start, c.end).some((a) => a.computed));
}

function firstOfField(atoms: Atom[], i: number): number {
  let j = i;
  while (j > 0 && atoms[j - 1].field === atoms[i].field && atoms[j - 1].end === atoms[j].start) j--;
  return j;
}

interface Sep {
  s: number; // separator start
  e: number; // separator end (value may start after following spaces)
}

function findSeps(T: string): Sep[] {
  const seps: Sep[] = [];
  // ":-" and " - " separate; a longer dash run is a blank line, not part of the separator
  const re = /\s*[:：]\s*[-–—]{1,2}(?![-–—])|\s*[:：]|\s[-–—]{1,2}(?=\s|$)/g;
  for (const m of T.matchAll(re)) {
    const s = m.index!;
    const e = s + m[0].length;
    const before = T[s - 1] ?? "";
    const after = T[e] ?? "";
    if (/^[:：]/.test(m[0].trim())) {
      if (/\d/.test(T[s + m[0].search(/[:：]/) - 1] ?? "") && /\d/.test(after)) continue; // 10:30
      if (T.slice(e, e + 2) === "//") continue; // http://
    } else {
      // dash separator: require something label-like before it on the same line
      if (!/[\p{L})]/u.test(before)) continue;
      // a long dash with text after it joins the two halves of a title ("Greenfield School — Admission
      // Form 2026"); typed forms use "-" or Word's "–" before a value
      if (m[0].includes("—") && /\S/.test(T.slice(e))) continue;
    }
    seps.push({ s, e });
  }
  return seps;
}

/** start index of the label that ends at `end` (exclusive), searching back to `floor`.
 *  `afterValue`: the region starts with the previous label's value ("Riya Patil Roll No"), so without a
 *  hard boundary the label is found word by word instead of taking the whole region. */
function labelStart(T: string, floor: number, end: number, afterValue = false): number {
  const region = T.slice(floor, end);
  // hard boundaries: tab, newline, 2+ spaces, leader chars
  const b = Math.max(region.lastIndexOf("\t"), region.lastIndexOf("\n"), region.search(/ {2,}(?!.* {2,})/) >= 0 ? lastMulti(region) : -1);
  let from = floor + (b >= 0 ? b + 1 : 0);
  while (from < end && /\s/.test(T[from])) from++;
  if (from === floor && !afterValue) return floor; // whole region is the label (start of paragraph/after boundary)
  if (b >= 0) return from;
  // soft: value and next label on the same line separated by single spaces -> label = last word(s)
  const toks: { s: number; w: string }[] = [];
  for (const m of region.matchAll(/\S+/g)) toks.push({ s: floor + m.index!, w: m[0] });
  if (toks.length === 0) return end;
  let k = toks.length - 1;
  while (k > 0) {
    const prev = toks[k - 1].w.toLowerCase().replace(/[’']s$/, "");
    const cur = toks[k].w.toLowerCase();
    if (CONNECTORS.has(prev) || LABEL_WORDS.test(prev.replace(/[^a-z.]/g, "")) || CONNECTORS.has(cur)) k--;
    else break;
  }
  return toks[k].s;
}
function lastMulti(region: string): number {
  let idx = -1;
  for (const m of region.matchAll(/ {2,}/g)) idx = m.index! + m[0].length - 1;
  return idx;
}

function labelColon(para: Para, T: string, out: Internal[]) {
  const seps = findSeps(T);
  let floor = 0;
  for (let i = 0; i < seps.length; i++) {
    const sep = seps[i];
    const lStart = labelStart(T, floor, sep.s);
    const label = T.slice(lStart, sep.s);
    let vs = sep.e;
    while (vs < T.length && (T[vs] === " " || T[vs] === "\u00a0")) vs++;
    // value region ends at newline/tab or the next label
    let regionEnd = T.length;
    const nl = T.slice(vs).search(/[\t\n]/);
    if (nl >= 0) regionEnd = vs + nl;
    if (i + 1 < seps.length && seps[i + 1].s < regionEnd) regionEnd = labelStart(T, vs, seps[i + 1].s, true);
    if (regionEnd < vs) regionEnd = vs;
    floor = Math.max(regionEnd, sep.e);
    if (!labelLike(label)) continue;
    let ve = regionEnd;
    while (ve > vs && /\s/.test(T[ve - 1])) ve--;
    // "(Reporting time: 10:00 a.m.)" -> the closing bracket belongs to the sentence, not the value
    while (ve > vs && /[)\]]/.test(T[ve - 1]) && !/[(\[]/.test(T.slice(vs, ve - 1))) ve--;
    const value = T.slice(vs, ve);
    if (value.length > 80) continue; // a sentence, not a value
    const blank = value.trim() === "";
    const hint = collapse(label);
    if (blank) {
      // insertion point right after the separator (+ the spaces that follow)
      out.push({ rule: "label_colon", scope: "inline", para, start: vs, end: vs, regionStart: sep.e, regionEnd: Math.max(regionEnd, vs), text: "", blank: true, underlined: false, hint });
    } else {
      const ul = para.atoms.filter((a) => a.end > vs && a.start < ve).every((a) => a.underline);
      out.push({ rule: "label_colon", scope: "inline", para, start: vs, end: ve, regionStart: sep.e, regionEnd: Math.max(regionEnd, ve), text: value, blank: false, underlined: ul, hint });
    }
  }
}

const PRIORITY: Record<Rule, number> = {
  placeholder: 0,
  box: 1,
  leader: 2,
  underline: 3,
  table_empty: 4,
  table_header: 4,
  table_value: 5,
  label_colon: 6,
};

function overlaps(a: Internal, b: Internal): boolean {
  // an empty "Label:" whose insertion point touches another place ("Name: ______") is that place
  const touches = (x: Internal, y: Internal) => x.rule === "label_colon" && x.start === x.end && y.start <= x.start && x.start <= y.end;
  if (touches(a, b) || touches(b, a)) return true;
  const as = a.regionStart ?? a.start;
  const ae = a.regionEnd ?? a.end;
  const bs = b.regionStart ?? b.start;
  const be = b.regionEnd ?? b.end;
  if (as === ae || bs === be) return as <= be && bs <= ae;
  return as < be && bs < ae;
}

function dedupeInline(cands: Internal[]): Internal[] {
  const sorted = [...cands].sort((a, b) => PRIORITY[a.rule] - PRIORITY[b.rule] || a.start - b.start);
  const kept: Internal[] = [];
  for (const c of sorted) {
    if (kept.some((k) => overlaps(k, c))) continue;
    kept.push(c);
  }
  // merge leaders that touch each other only via spaces (e.g. "____ ____")
  return kept.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------- table rules
function tableCandidates(table: Table) {
  const nRows = table.rows.length;
  const nCellsMax = Math.max(0, ...table.rows.map((r) => r.length));
  const isEmpty = (c: Cell) => !c.hasImage && cellText(c).trim() === "" && !c.blocks.some((b) => b.type === "tbl");
  const cellAt = (r: number, gcol: number) => table.rows[r]?.find((c) => c.col <= gcol && gcol < c.col + c.span);
  const header = table.rows[0] ?? [];
  // a header row (column titles) only for 3+ column tables; 2-column tables are treated as "label | value"
  const headerLike = nRows >= 2 && header.length >= 3 && header.every((c) => !isEmpty(c) && labelLike(cellText(c), 5));

  // rule 6: empty single-cell table (photo box etc.)
  if (nRows === 1 && nCellsMax === 1) {
    const c = table.rows[0][0];
    const t = cellText(c).trim();
    if (!c.hasImage && (t === "" || isPhotoText(t))) {
      table.cands.push({ rule: "box", scope: "cell", cell: c, start: 0, end: 0, text: t, blank: t === "", underlined: false, hint: "box" });
      return;
    }
  }

  for (const row of table.rows) {
    row.forEach((cell, ci) => {
      if (cell.vMerge === "continue") return;
      const t = cellText(cell).trim();
      const left = ci > 0 ? row[ci - 1] : undefined;
      const leftText = left ? cellText(left).trim() : "";
      if (isPhotoText(t) && !cell.hasImage) {
        table.cands.push({ rule: "box", scope: "cell", cell, start: 0, end: 0, text: t, blank: false, underlined: false, hint: "photo" });
        return;
      }
      if (isEmpty(cell)) {
        if (left && leftText && labelLike(leftText)) {
          table.cands.push({ rule: "table_empty", scope: "cell", cell, start: 0, end: 0, text: "", blank: true, underlined: false, hint: collapse(leftText) });
          return;
        }
        if (cell.row > 0) {
          const above = cellAt(0, cell.col);
          const at = above ? cellText(above).trim() : "";
          if (at && labelLike(at)) {
            table.cands.push({ rule: "table_header", scope: "cell", cell, start: 0, end: 0, text: "", blank: true, underlined: false, hint: collapse(at) });
            return;
          }
        }
        // empty cell spanning several rows (vertical merged box) => probably a photo box
        if (cell.vMerge === "restart") {
          table.cands.push({ rule: "box", scope: "cell", cell, start: 0, end: 0, text: "", blank: true, underlined: false, hint: "box" });
        }
        return;
      }
      // non-empty value cell right of a label cell; a cell holding a table is layout, not one value
      if (left && leftText && labelLike(leftText) && !isEmpty(left) && t.length <= 80 && !/[:：]\s*$/.test(t) && !cell.blocks.some((b) => b.type === "tbl")) {
        if (headerLike && cell.row === 0) return; // header row cells are labels themselves
        table.cands.push({ rule: "table_value", scope: "cell", cell, start: 0, end: 0, text: collapse(t), blank: false, underlined: false, hint: collapse(leftText) });
      }
    });
  }
}

// ---------------------------------------------------------------- main analysis
/** Version of the candidate rules (3: candidates carry flow/wrap; 4: and the value's own look; 5: a "Label:" over an empty cell is one place; 6: field codes and computed fields, containers, more blank shapes, any script's labels); stored analyses made by another version are re-checked candidate by candidate at fill time. */
export const DETECTOR_VERSION = 6;

/** Parts besides word/document.xml that can hold places (headers, footers, foot/endnotes). */
export const EXTRA_PART_RE = /^word\/(header\d*|footer\d*|footnotes|endnotes)\.xml$/;

/**
 * `xml` is word/document.xml, or a header/footer/notes part (`part` set; its root holds the paragraphs).
 * `idOffset` continues the candidate numbering after the main document's candidates.
 */
export function analyzeXml(xml: string, opts: { part?: string; idOffset?: number } = {}): Analysis {
  const doc = parseXml(xml);
  const body = opts.part ? doc.documentElement : doc.getElementsByTagNameNS(W_NS, "body")[0];
  if (!body) throw new Error("word/document.xml has no w:body");
  const walker = new Walker();
  const blocks = walker.walkContainer(body, opts.part ? `${opts.part}:body` : "body");

  // inline candidates per paragraph
  for (const p of walker.paras) {
    p.cands = dedupeInline(inlineCandidates(p));
    // hint for blanks without one: the text just before it in the same paragraph
    let prevEnd = 0;
    for (const c of p.cands) {
      if (!c.hint) {
        const seg = p.text.slice(prevEnd, c.start).split(/[\t\n]| {2,}/).pop() ?? "";
        const h = collapse(seg.replace(/\s*(:-|:|：|–|-)\s*$/, ""));
        if (h && labelLike(h)) c.hint = h;
        else if (!h && p.cell) c.hint = cellLabel(p.cell);
      }
      prevEnd = c.end;
    }
  }
  // table candidates
  for (const t of walker.tables) tableCandidates(t);
  // reconcile cell candidates with inline candidates inside / beside the cell
  for (const t of walker.tables) {
    t.cands = t.cands.filter((c) => {
      const cell = c.cell!;
      const paras = cellParas(cell);
      if (c.rule === "table_value") {
        const strong = paras.some((p) => p.cands.some((x) => x.rule !== "label_colon"));
        if (strong) return false; // the inline leader/placeholder is the precise place
        paras.forEach((p) => (p.cands = p.cands.filter((x) => x.rule !== "label_colon")));
        return true;
      }
      if (c.rule === "box") {
        paras.forEach((p) => (p.cands = []));
        return true;
      }
      // empty cell beside "Label:" -> the trailing empty label_colon in the left cell is the same place
      const left = cell.table.rows[cell.row].find((x) => x.col + x.span === cell.col);
      // ... and so is the one in the "Label:" cell over an empty cell that takes its name from it
      const over = c.rule === "table_header" ? cell.table.rows[0]?.find((x) => x.col <= cell.col && cell.col < x.col + x.span) : undefined;
      for (const from of [left, over])
        if (from)
          cellParas(from).forEach((p) => (p.cands = p.cands.filter((x) => !(x.rule === "label_colon" && x.blank && x.start >= p.text.trimEnd().length))));
      return true;
    });
  }

  // render plain (for context/alignment) and assign ids in document order
  const all: Internal[] = [];
  const plainOut = render(blocks, "plain", all);
  all.sort((a, b) => a.plainStart! - b.plainStart!);
  all.forEach((c, i) => (c.id = `B${(opts.idOffset ?? 0) + i + 1}`));
  const rendered = render(blocks, "marked", []).text;
  const plain = plainOut.text;

  const candidates: Candidate[] = all.map((c) => {
    const before = collapse(plain.slice(Math.max(0, c.plainStart! - 60), c.plainStart!));
    const after = collapse(plain.slice(c.plainEnd!, c.plainEnd! + 60));
    const base: Candidate = {
      id: c.id!,
      rule: c.rule,
      scope: c.scope,
      path: c.scope === "inline" ? c.para!.path : c.cell!.path,
      text: c.text,
      blank: c.blank,
      underlined: c.underlined,
      hint: c.hint,
      context: { before, after },
    };
    if (c.scope === "inline") {
      base.start = c.start;
      base.end = c.end;
      const as = c.para!.atoms.filter((a) => a.end > c.start && a.start < c.end);
      const ri = as.length ? [as[0].runIndex, as[as.length - 1].runIndex] : nearestRun(c.para!, c.start);
      base.runs = ri as [number, number];
    }
    return base;
  });

  return { doc, body, blocks, paras: walker.paras, tables: walker.tables, internals: all, candidates, rendered, plain };
}

/** label for a value cell: the label-like cell to its left, else the header cell above (row 0) */
function cellLabel(cell: Cell): string | undefined {
  const row = cell.table.rows[cell.row];
  const left = row.find((x) => x.col + x.span === cell.col);
  const lt = left ? collapse(cellText(left)) : "";
  if (lt && labelLike(lt)) return lt;
  if (cell.row > 0) {
    const above = cell.table.rows[0].find((x) => x.col <= cell.col && cell.col < x.col + x.span);
    const at = above ? collapse(cellText(above)) : "";
    if (at && labelLike(at)) return at;
  }
  return undefined;
}

function nearestRun(p: Para, pos: number): [number, number] {
  const before = p.atoms.filter((a) => a.end <= pos);
  const r = before.length ? before[before.length - 1].runIndex : p.atoms[0]?.runIndex ?? -1;
  return [r, r];
}

// ---------------------------------------------------------------- rendering
const MAX_STATIC_PARA = 160;

function render(blocks: Block[], mode: "plain" | "marked", collect: Internal[]): { text: string } {
  let out = "";
  const emit = (s: string) => (out += s);

  const mark = (c: Internal, original: string) => {
    if (mode === "plain") {
      c.plainStart = out.length;
      emit(original);
      c.plainEnd = out.length;
      collect.push(c);
    } else {
      const shown = collapse(c.text);
      emit(c.blank || !shown ? `⟦${c.id}⟧` : `⟦${c.id}: ${shown.length > 60 ? shown.slice(0, 57) + "…" : shown}⟧`);
    }
  };

  const paraInline = (p: Para): void => {
    const T = p.text;
    let pos = 0;
    const tidy = (s: string) => (mode === "plain" ? s.replace(/\t/g, "  ").replace(/\n/g, " ") : s.replace(/[\t\n]+/g, "  ").replace(/ {3,}/g, "  "));
    if (mode === "marked" && p.cands.length === 0 && T.length > MAX_STATIC_PARA) {
      emit(tidy(T.slice(0, MAX_STATIC_PARA)) + "…");
      return;
    }
    for (const c of p.cands) {
      emit(tidy(T.slice(pos, c.start)));
      mark(c, tidy(T.slice(Math.max(pos, c.start), c.end)));
      pos = Math.max(pos, c.end);
    }
    emit(tidy(T.slice(pos)));
  };

  const cellContent = (cell: Cell): void => {
    const cc = cell.table.cands.find((c) => c.cell === cell);
    if (cc) {
      mark(cc, collapse(cellText(cell)));
      return;
    }
    if (cell.vMerge === "continue") return;
    let first = true;
    for (const b of cell.blocks) {
      if (b.type === "p") {
        if (b.para.text.trim() === "" && b.para.cands.length === 0) continue;
        if (!first) emit(" / ");
        paraInline(b.para);
      } else {
        if (!first) emit(" / ");
        emit("{");
        b.table.rows.forEach((r, i) => {
          if (i) emit(" ; ");
          r.forEach((c, j) => {
            if (j) emit(" | ");
            cellContent(c);
          });
        });
        emit("}");
      }
      first = false;
    }
    if (cell.hasImage && mode === "marked") emit(first ? "[image]" : " [image]");
  };

  const walk = (bs: Block[]) => {
    for (const b of bs) {
      if (b.type === "p") {
        const p = b.para;
        if (p.text.trim() === "" && p.cands.length === 0) continue;
        if (p.textbox && mode === "marked") emit("[textbox] ");
        paraInline(p);
        emit("\n");
      } else {
        const t = b.table;
        const single = t.rows.length === 1 && t.rows[0].length === 1;
        if (single && mode === "marked") {
          emit("[box: ");
          cellContent(t.rows[0][0]);
          emit("]\n");
          continue;
        }
        for (const r of t.rows) {
          emit("| ");
          r.forEach((c, j) => {
            if (j) emit(" | ");
            cellContent(c);
          });
          emit(" |\n");
        }
      }
    }
  };
  walk(blocks);
  return { text: mode === "plain" ? out : out.replace(/ +\n/g, "\n") };
}

/** Fresh atoms (text pieces with their nodes) of one paragraph, e.g. after it was edited. */
export function paragraphAtoms(p: Element): { atoms: Atom[]; text: string; runs: Element[] } {
  const { para } = new Walker().paragraph(p, "", false);
  return { atoms: para.atoms, text: para.text, runs: para.runs };
}

/** Plain text of a table cell (all paragraphs, " / " separated). */
export function cellPlainText(cell: Cell): string {
  return cellText(cell);
}

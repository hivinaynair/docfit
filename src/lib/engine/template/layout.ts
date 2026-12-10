/**
 * Rough layout model of a .docx, good enough to estimate how many characters fit in a blank:
 * style resolution (font size and family), page and cell geometry, tab stops and character widths.
 * Units: twips (1/20 pt) for lengths, half-points for font sizes, as in WordprocessingML.
 */
import { A_NS, WP_NS, childW, childrenW, descendantsW, isW, parseXml, wAttr } from "../xml";

export interface TabStop {
  pos: number;
  val: string;
}

interface StyleDef {
  type: string;
  basedOn?: string;
  rPr?: Element;
  pPr?: Element;
}

export interface DocStyles {
  styles: Map<string, StyleDef>;
  defaultParaStyle?: string;
  defaultRPr?: Element;
  defaultPPr?: Element;
  /** theme fonts; `known` once read from the package's theme (else Word's own fallback is unknown here) */
  theme: { minor: string; major: string; known?: boolean };
  defaultTab: number;
}

export interface PageGeometry {
  widthTw: number;
  heightTw: number;
  textWidthTw: number;
  size: string;
}

export function loadStyles(stylesXml?: string, themeXml?: string, settingsXml?: string): DocStyles {
  const st: DocStyles = { styles: new Map(), theme: { minor: "Calibri", major: "Calibri Light" }, defaultTab: 720 };
  if (stylesXml) {
    const doc = parseXml(stylesXml);
    const dd = descendantsW(doc, "docDefaults")[0];
    st.defaultRPr = childW(childW(dd, "rPrDefault"), "rPr") ?? undefined;
    st.defaultPPr = childW(childW(dd, "pPrDefault"), "pPr") ?? undefined;
    for (const s of descendantsW(doc, "style")) {
      const id = wAttr(s, "styleId");
      if (!id) continue;
      const type = wAttr(s, "type") ?? "paragraph";
      st.styles.set(id, {
        type,
        basedOn: wAttr(childW(s, "basedOn"), "val") ?? undefined,
        rPr: childW(s, "rPr") ?? undefined,
        pPr: childW(s, "pPr") ?? undefined,
      });
      const isDefault = wAttr(s, "default");
      if (type === "paragraph" && (isDefault === "1" || isDefault === "true")) st.defaultParaStyle = id;
    }
  }
  if (themeXml) {
    try {
      const doc = parseXml(themeXml);
      const latin = (name: string) => {
        const f = doc.getElementsByTagNameNS(A_NS, name)[0];
        const l = f && (f.getElementsByTagNameNS(A_NS, "latin")[0] as Element | undefined);
        return l?.getAttribute("typeface") || undefined;
      };
      st.theme.known = !!latin("minorFont");
      st.theme.minor = latin("minorFont") ?? st.theme.minor;
      st.theme.major = latin("majorFont") ?? st.theme.major;
    } catch {
      /* keep defaults */
    }
  }
  if (settingsXml) {
    try {
      const doc = parseXml(settingsXml);
      const v = Number(wAttr(descendantsW(doc, "defaultTabStop")[0], "val"));
      if (v > 0) st.defaultTab = v;
    } catch {
      /* keep default */
    }
  }
  return st;
}

/** Walk a style and its basedOn chain, most specific first. */
function styleChain(st: DocStyles, id: string | null | undefined): StyleDef[] {
  const out: StyleDef[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const s = st.styles.get(id);
    if (!s) break;
    out.push(s);
    id = s.basedOn;
  }
  return out;
}

export interface RunProps {
  /** half-points */
  sz: number;
  font: string;
  /** `font` was set by the run, its styles or the document's theme (not a guess) */
  fontKnown: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

const onOff = (el: Element | null) => !!el && !["0", "false", "off", "none"].includes(wAttr(el, "val") ?? "1");

function paraStyleId(st: DocStyles, p: Element | null | undefined): string | undefined {
  const pPr = childW(p, "pPr");
  return wAttr(childW(pPr, "pStyle"), "val") ?? st.defaultParaStyle;
}

/** Effective run properties for a run (or a bare w:rPr) inside paragraph `p`. */
export function runProps(st: DocStyles, rPrOrRun: Element | null | undefined, p: Element | null | undefined): RunProps {
  let rPr: Element | null | undefined = rPrOrRun;
  if (rPr && isW(rPr, "r")) rPr = childW(rPr, "rPr");
  const layers: Element[] = [];
  if (rPr) layers.push(rPr);
  for (const s of styleChain(st, wAttr(childW(rPr, "rStyle"), "val"))) if (s.rPr) layers.push(s.rPr);
  for (const s of styleChain(st, paraStyleId(st, p))) if (s.rPr) layers.push(s.rPr);
  if (st.defaultRPr) layers.push(st.defaultRPr);
  let sz: number | undefined;
  let font: string | undefined;
  let bold: boolean | undefined;
  let italic: boolean | undefined;
  let underline: boolean | undefined;
  let fontKnown = false;
  for (const l of layers) {
    if (sz === undefined) {
      const v = Number(wAttr(childW(l, "sz"), "val"));
      if (v > 0) sz = v;
    }
    if (font === undefined) {
      const f = childW(l, "rFonts");
      if (f) {
        const ascii = wAttr(f, "ascii") ?? wAttr(f, "hAnsi");
        const theme = wAttr(f, "asciiTheme") ?? wAttr(f, "hAnsiTheme");
        if (ascii) [font, fontKnown] = [ascii, true];
        else if (theme) [font, fontKnown] = [theme.startsWith("major") ? st.theme.major : st.theme.minor, !!st.theme.known];
      }
    }
    if (bold === undefined) {
      const b = childW(l, "b");
      if (b) bold = !["0", "false", "off"].includes(wAttr(b, "val") ?? "1");
    }
    if (italic === undefined && childW(l, "i")) italic = onOff(childW(l, "i"));
    if (underline === undefined && childW(l, "u")) underline = onOff(childW(l, "u"));
  }
  return { sz: sz ?? 20, font: font ?? st.theme.minor, fontKnown, bold: bold ?? false, italic: italic ?? false, underline: underline ?? false };
}

/** Effective paragraph alignment; undefined for justified or other alignments. */
export function paraAlign(st: DocStyles, p: Element | null | undefined): "left" | "center" | "right" | undefined {
  const layers: (Element | undefined)[] = [childW(p, "pPr") ?? undefined, ...styleChain(st, paraStyleId(st, p)).map((s) => s.pPr), st.defaultPPr];
  for (const l of layers) {
    const jc = wAttr(childW(l, "jc"), "val");
    if (!jc) continue;
    if (jc === "left" || jc === "start") return "left";
    if (jc === "center") return "center";
    if (jc === "right" || jc === "end") return "right";
    return undefined;
  }
  return "left";
}

/** Effective paragraph indents and tab stops. */
export function paraProps(st: DocStyles, p: Element): { left: number; right: number; firstLine: number; tabs: TabStop[] } {
  const layers: Element[] = [];
  const pPr = childW(p, "pPr");
  if (pPr) layers.push(pPr);
  for (const s of styleChain(st, paraStyleId(st, p))) if (s.pPr) layers.push(s.pPr);
  if (st.defaultPPr) layers.push(st.defaultPPr);
  let ind: Element | undefined;
  for (const l of layers) {
    ind = childW(l, "ind") ?? undefined;
    if (ind) break;
  }
  const num = (v: string | null) => (v === null ? 0 : Number(v) || 0);
  const left = num(wAttr(ind, "left") ?? wAttr(ind, "start"));
  const right = num(wAttr(ind, "right") ?? wAttr(ind, "end"));
  const firstLine = num(wAttr(ind, "firstLine")) - num(wAttr(ind, "hanging"));
  // tab stops: style tabs first, direct ones override; "clear" removes
  const tabs = new Map<number, string>();
  for (const l of [...layers].reverse()) {
    for (const t of childrenW(childW(l, "tabs") ?? l.ownerDocument!.createElement("x"), "tab")) {
      const pos = Number(wAttr(t, "pos"));
      const val = wAttr(t, "val") ?? "left";
      if (!Number.isFinite(pos)) continue;
      if (val === "clear") tabs.delete(pos);
      else tabs.set(pos, val);
    }
  }
  return { left, right, firstLine, tabs: [...tabs].map(([pos, val]) => ({ pos, val })).sort((a, b) => a.pos - b.pos) };
}

const PAPER: [string, number, number][] = [
  ["A4", 11906, 16838],
  ["Letter", 12240, 15840],
  ["Legal", 12240, 20160],
  ["A5", 8391, 11906],
  ["A3", 16838, 23811],
  ["B5", 9979, 14175],
];

function sectText(sect: Element | undefined | null) {
  const pgSz = childW(sect, "pgSz");
  const pgMar = childW(sect, "pgMar");
  const w = Number(wAttr(pgSz, "w")) || 11906;
  const h = Number(wAttr(pgSz, "h")) || 16838;
  const ml = Number(wAttr(pgMar, "left")) || 1440;
  const mr = Number(wAttr(pgMar, "right")) || 1440;
  const gutter = Number(wAttr(pgMar, "gutter")) || 0;
  return { w, h, text: Math.max(1440, w - ml - mr - gutter) };
}

/** Width of one text column of the section that holds `el` (body content only; else the page's text width). */
export function sectionTextWidthTw(el: Element, page: PageGeometry): number {
  let top: Node = el;
  while (top.parentNode && !isW(top.parentNode, "body")) top = top.parentNode;
  if (!top.parentNode) return page.textWidthTw;
  // a section ends at the paragraph whose pPr holds its sectPr; the last one is the body's own
  let sect: Element | null = null;
  for (let n: Node | null = top; n && !sect; n = n.nextSibling) {
    if (isW(n, "p")) sect = childW(childW(n, "pPr"), "sectPr");
    else if (isW(n, "sectPr")) sect = n;
  }
  if (!sect) return page.textWidthTw;
  const text = sectText(sect).text;
  const cols = childW(sect, "cols");
  const own = cols ? childrenW(cols, "col").map((c) => Number(wAttr(c, "w")) || 0).filter((x) => x > 0) : [];
  // columns of their own widths: the narrowest one; else equal columns with the gap between them
  if (own.length > 1 && wAttr(cols, "equalWidth") !== "1" && wAttr(cols, "equalWidth") !== "true") return Math.min(...own);
  const num = Math.max(1, Number(wAttr(cols, "num")) || 1);
  const space = wAttr(cols, "space") === null ? 720 : Number(wAttr(cols, "space")) || 0;
  return Math.max(720, (text - (num - 1) * space) / num);
}

export function pageGeometry(docOrBody: Document | Element): PageGeometry {
  const sects = descendantsW(docOrBody, "sectPr");
  const { w, h, text } = sectText(sects[sects.length - 1]);
  const [pw, ph] = w <= h ? [w, h] : [h, w];
  const hit = PAPER.find(([, a, b]) => Math.abs(a - pw) <= 60 && Math.abs(b - ph) <= 60);
  const mm = (tw: number) => Math.round((tw / 1440) * 25.4);
  const name = hit ? hit[0] : `${mm(w)} × ${mm(h)} mm`;
  return { widthTw: w, heightTw: h, textWidthTw: text, size: hit && w > h ? `${name} landscape` : name };
}

/** Content width (twips) of a table cell: its own width or its grid columns, minus cell margins. */
export function cellContentWidth(tc: Element, gridCol: number, span: number, fallback: number): number {
  const tbl = ancestorW(tc, "tbl");
  const tcPr = childW(tc, "tcPr");
  const tcW = childW(tcPr, "tcW");
  let width = 0;
  if (tcW && (wAttr(tcW, "type") ?? "dxa") === "dxa") width = Number(wAttr(tcW, "w")) || 0;
  const grid = tbl ? childrenW(childW(tbl, "tblGrid") ?? tbl, "gridCol").map((g) => Number(wAttr(g, "w")) || 0) : [];
  const fromGrid = grid.slice(gridCol, gridCol + span).reduce((a, b) => a + b, 0);
  if (fromGrid > 0 && (width === 0 || Math.abs(fromGrid - width) > 20)) width = width === 0 ? fromGrid : Math.min(width, fromGrid);
  if (width === 0) width = fallback;
  const mar = (el: Element | null, side: string) => {
    const m = childW(el, side) ?? childW(el, side === "left" ? "start" : "end");
    return m ? Number(wAttr(m, "w")) || 0 : undefined;
  };
  const tblMar = childW(childW(tbl, "tblPr"), "tblCellMar");
  const tcMar = childW(tcPr, "tcMar");
  const left = mar(tcMar, "left") ?? mar(tblMar, "left") ?? 108;
  const right = mar(tcMar, "right") ?? mar(tblMar, "right") ?? 108;
  return Math.max(200, width - left - right);
}

/** Width (twips) of the text box holding `el`, if any. */
export function textboxWidth(el: Element): number | undefined {
  for (let n: Node | null = el.parentNode; n; n = n.parentNode) {
    if (n.nodeType !== 1) continue;
    const e = n as Element;
    if (e.namespaceURI === WP_NS && (e.localName === "anchor" || e.localName === "inline")) {
      const ext = e.getElementsByTagNameNS(WP_NS, "extent")[0] as Element | undefined;
      const cx = Number(ext?.getAttribute("cx"));
      if (cx > 0) return Math.max(200, Math.round(cx / 635) - 288);
      return undefined;
    }
    if (isW(e, "body")) return undefined;
  }
  return undefined;
}

export function ancestorW(el: Element, name: string): Element | null {
  for (let n: Node | null = el.parentNode; n; n = n.parentNode) if (isW(n, name)) return n as Element;
  return null;
}

/* ---------------------------------------------------------------- character widths */

/** Relative width of a font family against Times New Roman. */
export function fontScale(font: string): number {
  const f = font.toLowerCase();
  if (/courier|mono|cousine/.test(f)) return 1.25;
  if (/arial|helvetica|liberation sans|arimo|verdana|tahoma|segoe|nirmala|mangal|noto sans|noto serif|open sans|roboto/.test(f)) return 1.1;
  if (/calibri|carlito/.test(f)) return 1.0;
  if (/times|liberation serif|tinos|cambria|caladea|georgia|garamond|book antiqua|palatino/.test(f)) return 1.0;
  return 1.05;
}

/** Width of one character in em (Times-like metrics). */
export function charEm(ch: string): number {
  const c = ch.codePointAt(0) ?? 32;
  if (ch === " " || ch === " ") return 0.25;
  if (c >= 0x0900 && c <= 0x0dff) {
    // Indic: combining marks take no advance
    if ((c >= 0x093a && c <= 0x094f && c !== 0x093d) || (c >= 0x0951 && c <= 0x0957) || c === 0x0901 || c === 0x0902 || c === 0x0903 || c === 0x0962 || c === 0x0963)
      return 0;
    return 0.6;
  }
  if ("il.,:;'|!`".includes(ch)) return 0.28;
  if ("fjtrI()[]{}-/\\\"".includes(ch)) return 0.35;
  if (ch === "_") return 0.5;
  if (ch === "…") return 1.0;
  if (/[0-9]/.test(ch)) return 0.5;
  if ("mwMW@%".includes(ch)) return 0.88;
  if (/[A-Z]/.test(ch)) return 0.68;
  if (/[a-z]/.test(ch)) return 0.46;
  return 0.55;
}

/** Text width in twips at size `sz` (half-points). */
export function textWidthTw(text: string, sz: number, font: string): number {
  let em = 0;
  for (const ch of text) em += charEm(ch);
  return em * (sz / 2) * 20 * fontScale(font);
}

/** Average width (twips) of one character of a typical filled-in value. */
export function avgValueCharTw(sz: number, font: string): number {
  return 0.5 * (sz / 2) * 20 * fontScale(font);
}

/** Next tab stop strictly after x (paragraph-relative twips). */
export function nextTabStop(x: number, tabs: TabStop[], defaultTab: number): number {
  const custom = tabs.find((t) => t.pos > x + 10 && t.val !== "bar");
  if (custom) return custom.pos;
  const last = tabs.length ? Math.max(...tabs.map((t) => t.pos)) : 0;
  const base = Math.max(x, last);
  return (Math.floor(base / defaultTab) + 1) * defaultTab;
}


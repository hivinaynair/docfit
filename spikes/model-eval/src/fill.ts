/**
 * Plain-code filling: write values into the detector's candidate locations, keeping the template's formatting.
 *
 *   fillTemplate(docx, places, values) -> docx buffer
 *     places: the labelled places (only action === "fill" ones are written)
 *     values: { [candidateId]: value }
 */
import { XMLSerializer } from "@xmldom/xmldom";
import { analyze, W_NS, type Internal, type Para, type Cell, type Analysis } from "./detect.ts";

const XML_NS = "http://www.w3.org/XML/1998/namespace";

export interface FillPlace {
  id: string;
  action: "fill" | "leave";
}

export async function fillTemplate(docx: Buffer | Uint8Array, places: FillPlace[], values: Record<string, string>): Promise<Buffer> {
  const a = await analyze(docx);
  fillAnalysis(a, places, values);
  const xml = new XMLSerializer().serializeToString(a.doc as any);
  a.zip.file("word/document.xml", xml);
  return a.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export function fillAnalysis(a: Analysis, places: FillPlace[], values: Record<string, string>) {
  const fill = new Set(places.filter((p) => p.action === "fill").map((p) => p.id));
  const todo = a.internals.filter((c) => fill.has(c.id!) && values[c.id!] !== undefined);
  // inline: per paragraph, right-to-left so earlier offsets stay valid
  const byPara = new Map<Para, Internal[]>();
  for (const c of todo) {
    if (c.scope === "inline") {
      const l = byPara.get(c.para!) ?? [];
      l.push(c);
      byPara.set(c.para!, l);
    } else if (c.rule !== "box") fillCell(a.doc, c.cell!, values[c.id!]);
  }
  for (const [p, cs] of byPara) for (const c of cs.sort((x, y) => y.start - x.start)) fillInline(a.doc, p, c, values[c.id!]);
}

// ---------------------------------------------------------------- helpers
function wEl(doc: Document, name: string): Element {
  return doc.createElementNS(W_NS, `w:${name}`);
}
function setText(t: Element, text: string) {
  while (t.firstChild) t.removeChild(t.firstChild);
  t.appendChild(t.ownerDocument!.createTextNode(text));
  t.setAttributeNS(XML_NS, "xml:space", "preserve");
}
function rPrOf(run: Element | undefined): Element | null {
  if (!run) return null;
  for (let c = run.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (c as Element).localName === "rPr") return c as Element;
  return null;
}
function newRun(doc: Document, text: string, rPr: Element | null, opts: { dropBold?: boolean; underline?: boolean } = {}): Element {
  const r = wEl(doc, "r");
  if (rPr) {
    const copy = rPr.cloneNode(true) as Element;
    if (opts.dropBold) for (const n of ["b", "bCs"]) for (const e of Array.from(copy.getElementsByTagNameNS(W_NS, n))) copy.removeChild(e);
    if (opts.underline === false) for (const e of Array.from(copy.getElementsByTagNameNS(W_NS, "u"))) copy.removeChild(e);
    r.appendChild(copy);
  }
  const t = wEl(doc, "t");
  setText(t, text);
  r.appendChild(t);
  return r;
}

/** replace [start,end) of a paragraph's logical text with value, editing the existing w:t / w:tab nodes in place */
function fillInline(doc: Document, p: Para, c: Internal, value: string) {
  const atoms = p.atoms;
  if (c.start === c.end) {
    // insertion point after "Label:" — new run after the run holding the label, label formatting minus bold
    const before = [...atoms].reverse().find((x) => x.end <= c.start) ?? atoms[0];
    const needSpace = c.start > 0 && !/\s/.test(p.text[c.start - 1]);
    const run = newRun(doc, (needSpace ? " " : "") + value, rPrOf(before?.run), { dropBold: true });
    if (before) {
      // split the label run if the insertion point is inside its text
      const local = c.start - before.start;
      if (before.kind === "t" && local < before.text.length) {
        const cur = before.node.textContent ?? "";
        setText(before.node, cur.slice(0, local));
        const tail = newRun(doc, cur.slice(local), rPrOf(before.run));
        before.run.parentNode!.insertBefore(tail, before.run.nextSibling);
      }
      before.run.parentNode!.insertBefore(run, before.run.nextSibling);
    } else p.el.appendChild(run);
    return;
  }
  const hit = atoms.filter((x) => x.end > c.start && x.start < c.end);
  if (!hit.length) return;
  let placed = false;
  for (const at of hit) {
    const s = Math.max(c.start, at.start) - at.start;
    const e = Math.min(c.end, at.end) - at.start;
    if (at.kind === "t") {
      const cur = at.node.textContent ?? "";
      setText(at.node, cur.slice(0, s) + (placed ? "" : value) + cur.slice(e));
      placed = true;
    } else {
      // tab / break inside the blank
      if (!placed) {
        const t = wEl(doc, "t");
        setText(t, value);
        at.node.parentNode!.insertBefore(t, at.node);
        placed = true;
      }
      at.node.parentNode!.removeChild(at.node);
    }
  }
}

/** replace the whole content of a table cell with one run holding value */
function fillCell(doc: Document, cell: Cell, value: string) {
  const tc = cell.el;
  const paras = Array.from(tc.childNodes).filter((n) => n.nodeType === 1 && (n as Element).localName === "p") as Element[];
  const firstRun = (el: Element) => el.getElementsByTagNameNS(W_NS, "r")[0] as Element | undefined;
  let rPr: Element | null = null;
  let dropBold = false;
  const own = paras.map(firstRun).find(Boolean);
  if (own) rPr = rPrOf(own);
  else {
    // empty cell: take the label cell's run formatting (left neighbour, else header above), minus bold
    const row = cell.table.rows[cell.row];
    const left = row.find((x) => x.col + x.span === cell.col);
    const above = cell.row > 0 ? cell.table.rows[0].find((x) => x.col <= cell.col && cell.col < x.col + x.span) : undefined;
    const src = [left, above].map((x) => x && firstRun(x.el)).find(Boolean);
    rPr = rPrOf(src);
    dropBold = true;
    // an empty paragraph may still carry run props in its paragraph mark (w:pPr/w:rPr): prefer them
    const markRPr = paras[0]?.getElementsByTagNameNS(W_NS, "pPr")[0]?.getElementsByTagNameNS(W_NS, "rPr")[0] as Element | undefined;
    if (markRPr && markRPr.childNodes.length) {
      rPr = markRPr;
      dropBold = false;
    }
  }
  let p = paras[0];
  if (!p) {
    p = wEl(doc, "p");
    tc.appendChild(p);
  }
  for (const extra of paras.slice(1)) tc.removeChild(extra);
  for (const ch of Array.from(p.childNodes)) if (!(ch.nodeType === 1 && (ch as Element).localName === "pPr")) p.removeChild(ch);
  p.appendChild(newRun(doc, value, rPr, { dropBold }));
}

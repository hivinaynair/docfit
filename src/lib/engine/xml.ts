/** Small DOM helpers for WordprocessingML (xmldom, pure JS). */
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

export const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const MC_NS = "http://schemas.openxmlformats.org/markup-compatibility/2006";
export const XML_NS = "http://www.w3.org/XML/1998/namespace";
export const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
export const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";

export function parseXml(xml: string): Document {
  const errors: string[] = [];
  const doc = new DOMParser({
    onError: (level: string, msg: string) => {
      if (level === "fatalError" || level === "error") errors.push(msg);
    },
  }).parseFromString(xml, "text/xml") as unknown as Document;
  if (errors.length || !doc || !doc.documentElement) throw new Error(`invalid XML: ${errors[0] ?? "no root"}`);
  return doc;
}

export function serializeXml(doc: Document | Node): string {
  return new XMLSerializer().serializeToString(doc as never);
}

export function isW(n: Node | null | undefined, name: string): n is Element {
  return !!n && n.nodeType === 1 && (n as Element).localName === name && (n as Element).namespaceURI === W_NS;
}

export function wAttr(el: Element | null | undefined, name: string): string | null {
  if (!el) return null;
  if (!el.hasAttributeNS(W_NS, name)) return null;
  return el.getAttributeNS(W_NS, name);
}

export function setWAttr(el: Element, name: string, value: string): void {
  el.setAttributeNS(W_NS, `w:${name}`, value);
}

export function childW(el: Element | null | undefined, name: string): Element | null {
  if (!el) return null;
  for (let c = el.firstChild; c; c = c.nextSibling) if (isW(c, name)) return c as Element;
  return null;
}

export function childrenW(el: Element, name: string): Element[] {
  const out: Element[] = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (isW(c, name)) out.push(c as Element);
  return out;
}

export function elementChildren(el: Element): Element[] {
  const out: Element[] = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c as Element);
  return out;
}

export function descendantsW(el: Element | Document, name: string): Element[] {
  return Array.from(el.getElementsByTagNameNS(W_NS, name) as unknown as ArrayLike<Element>);
}

export function wEl(doc: Document, name: string): Element {
  return doc.createElementNS(W_NS, `w:${name}`);
}

/** Get or create a w:* child, inserted according to `order` (OOXML sequences are ordered). */
export function ensureChildW(parent: Element, name: string, order: readonly string[] = []): Element {
  const existing = childW(parent, name);
  if (existing) return existing;
  const el = wEl(parent.ownerDocument!, name);
  const idx = order.indexOf(name);
  if (idx >= 0) {
    for (let c = parent.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      const ci = order.indexOf((c as Element).localName);
      if (ci > idx) {
        parent.insertBefore(el, c);
        return el;
      }
    }
  }
  parent.appendChild(el);
  return el;
}

export function removeChildrenW(parent: Element, name: string): void {
  for (const c of childrenW(parent, name)) parent.removeChild(c);
}

/** Order of w:rPr children (ECMA-376 CT_RPr sequence). */
export const RPR_ORDER = [
  "rStyle", "rFonts", "b", "bCs", "i", "iCs", "caps", "smallCaps", "strike", "dstrike", "outline", "shadow", "emboss",
  "imprint", "noProof", "snapToGrid", "vanish", "webHidden", "color", "spacing", "w", "kern", "position", "sz", "szCs",
  "highlight", "u", "effect", "bdr", "shd", "fitText", "vertAlign", "rtl", "cs", "em", "lang", "eastAsianLayout",
  "specVanish", "oMath",
] as const;

/** Order of w:pPr children (ECMA-376 CT_PPr sequence). */
export const PPR_ORDER = [
  "pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr", "suppressLineNumbers",
  "pBdr", "shd", "tabs", "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE",
  "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents",
  "suppressOverlap", "jc", "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle",
  "rPr", "sectPr", "pPrChange",
] as const;

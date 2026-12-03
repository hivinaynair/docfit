/**
 * Join filled documents (all made from the same template) into one .docx, one student per section.
 * Each document's body becomes its own section with the template's page setup (size, margins, borders,
 * headers/footers), starting on a new page, so nothing of the layout is lost.
 */
import JSZip from "jszip";
import { W_NS, WP_NS, childW, elementChildren, ensureChildW, isW, parseXml, serializeXml, setWAttr, wEl } from "../xml";

const W14_NS = "http://schemas.microsoft.com/office/word/2010/wordml";

function bodyOf(doc: Document): Element {
  const body = doc.getElementsByTagNameNS(W_NS, "body")[0];
  if (!body) throw new Error("document has no body");
  return body;
}

/** Ensure the section starts on a new page. */
function nextPage(sectPr: Element) {
  setWAttr(ensureChildW(sectPr, "type", ["footnotePr", "endnotePr", "type", "pgSz"]), "val", "nextPage");
}

export async function combineDocx(docs: Uint8Array[]): Promise<Uint8Array> {
  if (!docs.length) throw new Error("no documents to combine");
  const baseZip = await JSZip.loadAsync(docs[0]);
  if (docs.length === 1) return baseZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const baseDoc = parseXml(await baseZip.file("word/document.xml")!.async("string"));
  const baseBody = bodyOf(baseDoc);

  let docPrId = 1;
  let bookmarkId = 1;
  const renumber = (root: Element) => {
    for (const el of Array.from(root.getElementsByTagNameNS(WP_NS, "docPr") as unknown as ArrayLike<Element>)) el.setAttribute("id", String(docPrId++));
    const bm = new Map<string, string>();
    for (const name of ["bookmarkStart", "bookmarkEnd"])
      for (const el of Array.from(root.getElementsByTagNameNS(W_NS, name) as unknown as ArrayLike<Element>)) {
        const old = el.getAttributeNS(W_NS, "id") ?? "";
        if (!bm.has(old)) bm.set(old, String(bookmarkId++));
        setWAttr(el, "id", bm.get(old)!);
      }
    // paragraph ids must be unique in a document; Word regenerates them when missing
    for (const el of Array.from(root.getElementsByTagNameNS(W_NS, "p") as unknown as ArrayLike<Element>)) {
      el.removeAttributeNS(W14_NS, "paraId");
      el.removeAttributeNS(W14_NS, "textId");
    }
  };

  const parts: { children: Element[]; sectPr: Element | null }[] = [];
  for (let i = 0; i < docs.length; i++) {
    const doc = i === 0 ? baseDoc : parseXml(await (await JSZip.loadAsync(docs[i])).file("word/document.xml")!.async("string"));
    const body = bodyOf(doc);
    const kids = elementChildren(body);
    const last = kids[kids.length - 1];
    const sectPr = last && isW(last, "sectPr") ? last : null;
    parts.push({ children: kids.filter((k) => k !== sectPr), sectPr });
  }

  // rebuild the base body
  while (baseBody.firstChild) baseBody.removeChild(baseBody.firstChild);
  parts.forEach((part, i) => {
    const isLast = i === parts.length - 1;
    const imported = part.children.map((k) => (i === 0 ? k : (baseDoc.importNode(k, true) as Element)));
    for (const k of imported) {
      renumber(k);
      baseBody.appendChild(k);
    }
    const sect = part.sectPr ? (i === 0 ? part.sectPr : (baseDoc.importNode(part.sectPr, true) as Element)) : wEl(baseDoc, "sectPr");
    if (i > 0) nextPage(sect);
    if (isLast) {
      baseBody.appendChild(sect);
      return;
    }
    // a section break lives in the pPr of the section's last paragraph
    let lastP = imported.length ? imported[imported.length - 1] : null;
    if (!lastP || !isW(lastP, "p")) {
      lastP = wEl(baseDoc, "p");
      baseBody.appendChild(lastP);
    }
    const pPr = childW(lastP, "pPr") ?? lastP.insertBefore(wEl(baseDoc, "pPr"), lastP.firstChild);
    const existing = childW(pPr, "sectPr");
    if (existing) pPr.removeChild(existing);
    // sectPr goes after rPr and before pPrChange
    const change = childW(pPr, "pPrChange");
    if (change) pPr.insertBefore(sect, change);
    else pPr.appendChild(sect);
  });
  // the first section of each later document must start on a new page: its sectPr (carried by the
  // previous section's end) is applied to the following content; mark every section as nextPage
  for (const s of Array.from(baseBody.getElementsByTagNameNS(W_NS, "sectPr") as unknown as ArrayLike<Element>)) nextPage(s);

  baseZip.file("word/document.xml", serializeXml(baseDoc));
  return baseZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

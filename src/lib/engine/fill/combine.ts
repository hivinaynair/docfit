/**
 * Join filled documents (all made from the same template) into one .docx, one student per section.
 * Each document's body becomes its own section with the template's page setup (size, margins, borders,
 * headers/footers), starting on a new page, so nothing of the layout is lost.
 */
import JSZip from "jszip";
import { W_NS, WP_NS, childW, elementChildren, ensureChildW, isW, parseXml, serializeXml, setWAttr, wAttr, wEl } from "../xml";
import { DEVANAGARI_FONT, declareDevanagariFont } from "./fill";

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
  // bookmark ids pair a start with its end anywhere in one document: one map per document
  let bm = new Map<string, string>();
  let docIndex = 0;
  const renumber = (root: Element) => {
    for (const el of Array.from(root.getElementsByTagNameNS(WP_NS, "docPr") as unknown as ArrayLike<Element>)) el.setAttribute("id", String(docPrId++));
    for (const name of ["bookmarkStart", "bookmarkEnd"])
      for (const el of Array.from(root.getElementsByTagNameNS(W_NS, name) as unknown as ArrayLike<Element>)) {
        const old = el.getAttributeNS(W_NS, "id") ?? "";
        if (!bm.has(old)) bm.set(old, String(bookmarkId++));
        setWAttr(el, "id", bm.get(old)!);
        // bookmark names must be unique too
        const bmName = wAttr(el, "name");
        if (bmName && docIndex > 0) setWAttr(el, "name", `${bmName.slice(0, 34)}_${docIndex + 1}`);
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

  const numbering = await listRestarter(baseZip);

  // rebuild the base body
  while (baseBody.firstChild) baseBody.removeChild(baseBody.firstChild);
  parts.forEach((part, i) => {
    const isLast = i === parts.length - 1;
    bm = new Map();
    docIndex = i;
    const imported = part.children.map((k) => (i === 0 ? k : (baseDoc.importNode(k, true) as Element)));
    if (i > 0) numbering?.restart(imported);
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
  numbering?.save();
  // a Devanagari value in any document needs the font declaration in the combined file
  for (const d of docs.slice(1)) {
    const ft = await (await JSZip.loadAsync(d)).file("word/fontTable.xml")?.async("string");
    if (ft?.includes(DEVANAGARI_FONT)) {
      await declareDevanagariFont(baseZip);
      break;
    }
  }
  return baseZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Lists of every later document must start again at 1 (the same w:numId would continue the numbering
 * across students). Each document gets its own w:num per list, with a start override on every level.
 */
async function listRestarter(zip: JSZip): Promise<{ restart: (els: Element[]) => void; save: () => void } | null> {
  const f = zip.file("word/numbering.xml");
  if (!f) return null;
  const doc = parseXml(await f.async("string"));
  const root = doc.documentElement;
  const nums = new Map<string, Element>();
  const abstracts = new Map<string, Element>();
  let maxId = 0;
  for (const el of elementChildren(root)) {
    if (isW(el, "num")) {
      const id = wAttr(el, "numId") ?? "";
      nums.set(id, el);
      maxId = Math.max(maxId, Number(id) || 0);
    } else if (isW(el, "abstractNum")) abstracts.set(wAttr(el, "abstractNumId") ?? "", el);
  }
  const startOf = (abs: Element | undefined, ilvl: number) => {
    const lvl = abs && elementChildren(abs).find((l) => isW(l, "lvl") && wAttr(l, "ilvl") === String(ilvl));
    return wAttr(childW(lvl, "start"), "val") ?? "1";
  };
  return {
    restart(els: Element[]) {
      const remap = new Map<string, string>();
      for (const el of els)
        for (const numId of Array.from(el.getElementsByTagNameNS(W_NS, "numId") as unknown as ArrayLike<Element>)) {
          const old = wAttr(numId, "val") ?? "";
          const src = nums.get(old);
          if (!src || old === "0") continue;
          if (!remap.has(old)) {
            const absId = wAttr(childW(src, "abstractNumId"), "val") ?? "";
            const num = wEl(doc, "num");
            const id = String(++maxId);
            setWAttr(num, "numId", id);
            const a = wEl(doc, "abstractNumId");
            setWAttr(a, "val", absId);
            num.appendChild(a);
            for (let ilvl = 0; ilvl < 9; ilvl++) {
              const o = wEl(doc, "lvlOverride");
              setWAttr(o, "ilvl", String(ilvl));
              const so = wEl(doc, "startOverride");
              setWAttr(so, "val", startOf(abstracts.get(absId), ilvl));
              o.appendChild(so);
              num.appendChild(o);
            }
            // w:num elements come before w:numIdMacAtCleanup
            root.insertBefore(num, childW(root, "numIdMacAtCleanup"));
            remap.set(old, id);
          }
          setWAttr(numId, "val", remap.get(old)!);
        }
    },
    save() {
      zip.file("word/numbering.xml", serializeXml(doc));
    },
  };
}

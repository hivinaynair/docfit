/**
 * Join filled documents (all made from the same template) into one .docx, one student per section.
 * Each document's body becomes its own section with the template's page setup (size, margins, borders,
 * headers/footers), starting on a new page, so nothing of the layout is lost.
 */
import JSZip from "jszip";
import { PPR_ORDER, R_NS, W_NS, WP_NS, childW, descendantsW, elementChildren, ensureChildW, isW, parseXml, serializeXml, setWAttr, wAttr, wEl } from "../xml";
import { DEVANAGARI_FONT, declareDevanagariFont } from "./fill";

const W14_NS = "http://schemas.microsoft.com/office/word/2010/wordml";
const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types";
const DOC_RELS = "word/_rels/document.xml.rels";

function bodyOf(doc: Document): Element {
  const body = doc.getElementsByTagNameNS(W_NS, "body")[0];
  if (!body) throw new Error("document has no body");
  return body;
}

/** Order of w:sectPr children (ECMA-376 CT_SectPr sequence). */
const SECTPR_ORDER = [
  "headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar", "paperSrc", "pgBorders",
  "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter",
  "docGrid", "printerSettings", "sectPrChange",
];

/** Ensure the section starts on a new page. */
function nextPage(sectPr: Element) {
  setWAttr(ensureChildW(sectPr, "type", SECTPR_ORDER), "val", "nextPage");
}

/** Page numbers start again in a document's first section (a start the template sets is kept). */
function restartPages(sectPr: Element) {
  const pg = ensureChildW(sectPr, "pgNumType", SECTPR_ORDER);
  if (!wAttr(pg, "start")) setWAttr(pg, "start", "1");
}

/** Hidden bookmark (leading underscore) at the end of document `i`. */
const endMark = (i: number) => `_DocfitEnd${i + 1}`;

/**
 * "Page 2 of 3" must count one document's pages, as in the PDF export, not the whole combined file.
 * NUMPAGES becomes PAGEREF to a bookmark at the end of the document: as page numbers restart at each
 * document, the page of its end is its page count. (SECTIONPAGES would count only one section of a
 * template that has several, and LibreOffice prints its stored value instead of computing it.)
 * Returns whether the part has such a field.
 */
function pagesOfDocument(root: Element, i: number): boolean {
  const re = /\bNUMPAGES\b/gi;
  const to = `PAGEREF ${endMark(i)}`;
  let found = false;
  for (const f of descendantsW(root, "fldSimple")) {
    const instr = wAttr(f, "instr");
    if (!instr || !/NUMPAGES/i.test(instr)) continue;
    setWAttr(f, "instr", instr.replace(re, to));
    found = true;
  }
  for (const t of descendantsW(root, "instrText")) {
    if (!/NUMPAGES/i.test(t.textContent ?? "")) continue;
    t.textContent = (t.textContent ?? "").replace(re, to);
    found = true;
  }
  return found;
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

  const copier = await partCopier(baseZip);
  // documents with a "number of pages" field get the bookmark it points at
  const countsPages = new Set<number>();
  // headers, footers and notes of each document: ids renumbered with the body's, page count per document
  const preparePart = (root: Element, i: number, pages: boolean) => {
    bm = new Map();
    docIndex = i;
    renumber(root);
    if (pages && pagesOfDocument(root, i)) countsPages.add(i);
  };
  let devanagari = false;
  const parts: { children: Element[]; sectPr: Element | null }[] = [];
  for (let i = 0; i < docs.length; i++) {
    const zip = i === 0 ? baseZip : await JSZip.loadAsync(docs[i]);
    const doc = i === 0 ? baseDoc : parseXml(await zip.file("word/document.xml")!.async("string"));
    // each document's headers, footers and notes carry its own values: the sections point at its own copies
    await copier.bring(zip, doc, i, preparePart);
    // a Devanagari value in any document needs the font declaration in the combined file
    if (i > 0 && !devanagari) devanagari = !!(await zip.file("word/fontTable.xml")?.async("string"))?.includes(DEVANAGARI_FONT);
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
    let firstSect: Element | null = null;
    for (const k of imported) {
      renumber(k);
      if (pagesOfDocument(k, i)) countsPages.add(i);
      firstSect ??= isW(k, "p") ? childW(childW(k, "pPr"), "sectPr") : null;
      baseBody.appendChild(k);
    }
    const sect = part.sectPr ? (i === 0 ? part.sectPr : (baseDoc.importNode(part.sectPr, true) as Element)) : wEl(baseDoc, "sectPr");
    if (i > 0) {
      nextPage(sect);
      // page numbers continued from the previous student's pages
      restartPages(firstSect ?? sect);
    }
    const markEnd = (p: Element | null | undefined) => {
      if (!p || !countsPages.has(i)) return;
      const id = String(bookmarkId++);
      const start = wEl(baseDoc, "bookmarkStart");
      setWAttr(start, "id", id);
      setWAttr(start, "name", endMark(i));
      const end = wEl(baseDoc, "bookmarkEnd");
      setWAttr(end, "id", id);
      p.appendChild(start);
      p.appendChild(end);
    };
    if (isLast) {
      const tail = imported[imported.length - 1];
      markEnd(tail && (isW(tail, "p") ? tail : descendantsW(tail, "p").pop()));
      baseBody.appendChild(sect);
      return;
    }
    // a section break lives in the pPr of the section's last paragraph
    let lastP = imported.length ? imported[imported.length - 1] : null;
    if (!lastP || !isW(lastP, "p")) {
      lastP = wEl(baseDoc, "p");
      baseBody.appendChild(lastP);
    }
    markEnd(lastP);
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
  copier.save();
  if (devanagari) await declareDevanagariFont(baseZip);
  return baseZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Lists of every later document must start again at 1 (the same w:numId would continue the numbering
 * across students). Each document gets its own w:num per list, with a start override on every level.
 * A paragraph numbered by its style (List Number) gets the list written on it, so it can point at its
 * document's own w:num.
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
  const styleList = await styleNumbering(zip);
  // the level a style's list uses: the style's own ilvl, else the list level linked to the style, else 0
  const levelOf = (numId: string, styleId: string, ilvl: string | null) => {
    if (ilvl) return ilvl;
    const abs = abstracts.get(wAttr(childW(nums.get(numId), "abstractNumId"), "val") ?? "");
    const lvl = abs && elementChildren(abs).find((l) => isW(l, "lvl") && wAttr(childW(l, "pStyle"), "val") === styleId);
    return wAttr(lvl, "ilvl") ?? "0";
  };
  return {
    restart(els: Element[]) {
      for (const el of els)
        for (const p of isW(el, "p") ? [el, ...descendantsW(el, "p")] : descendantsW(el, "p")) {
          const pPr = childW(p, "pPr");
          const direct = childW(pPr, "numPr");
          if (childW(direct, "numId")) continue;
          const styleId = wAttr(childW(pPr, "pStyle"), "val") ?? styleList.defaultId;
          const list = styleId ? styleList.of(styleId) : null;
          if (!list || !nums.has(list.numId)) continue;
          const own = pPr ?? p.insertBefore(wEl(p.ownerDocument!, "pPr"), p.firstChild);
          const numPr = direct ?? ensureChildW(own, "numPr", PPR_ORDER);
          let ilvl = childW(numPr, "ilvl");
          if (!ilvl) {
            ilvl = numPr.insertBefore(wEl(p.ownerDocument!, "ilvl"), numPr.firstChild);
            setWAttr(ilvl, "val", levelOf(list.numId, styleId!, list.ilvl));
          }
          const numId = numPr.insertBefore(wEl(p.ownerDocument!, "numId"), ilvl.nextSibling);
          setWAttr(numId, "val", list.numId);
        }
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

type Rel = { id: string; type: string; target: string; external: boolean };

const relsPath = (part: string) => {
  const i = part.lastIndexOf("/");
  return `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`;
};

/** Zip path of a relationship target, relative to the part that holds the relationship. */
function resolveTarget(fromPart: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const segs = fromPart.split("/").slice(0, -1);
  for (const s of target.split("/")) {
    if (s === "..") segs.pop();
    else if (s && s !== ".") segs.push(s);
  }
  return segs.join("/");
}

function readRels(xml: string | undefined): Rel[] {
  if (!xml) return [];
  return Array.from(parseXml(xml).getElementsByTagNameNS(REL_NS, "Relationship") as unknown as ArrayLike<Element>).map((r) => ({
    id: r.getAttribute("Id") ?? "",
    type: r.getAttribute("Type") ?? "",
    target: r.getAttribute("Target") ?? "",
    external: r.getAttribute("TargetMode") === "External",
  }));
}

function relsXml(rels: Rel[]): string {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const items = rels.map((r) => `<Relationship Id="${esc(r.id)}" Type="${esc(r.type)}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${REL_NS}">${items.join("")}</Relationships>`;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Next free relationship id in a part's relationships. */
function nextRelId(rels: Rel[]): string {
  let n = 0;
  for (const r of rels) n = Math.max(n, Number(/^rId(\d+)$/.exec(r.id)?.[1] ?? 0));
  return `rId${n + 1}`;
}

/**
 * Brings each later document's headers, footers and foot/endnotes into the combined package. Only the
 * body was taken from later documents before, so every section showed the first student's header values.
 * A part (with everything it links to) that is byte-identical to the first document's is shared, so a
 * template with a static header adds nothing per student.
 */
async function partCopier(base: JSZip) {
  const docRels = readRels(await base.file(DOC_RELS)?.async("string"));
  const ct = parseXml(await base.file("[Content_Types].xml")!.async("string"));
  const overrides = new Map<string, Element>();
  const defaults = new Set<string>();
  for (const el of elementChildren(ct.documentElement)) {
    if (el.localName === "Override") overrides.set(el.getAttribute("PartName") ?? "", el);
    else if (el.localName === "Default") defaults.add((el.getAttribute("Extension") ?? "").toLowerCase());
  }
  const names = new Set(Object.keys(base.files));
  const nextNo = new Map<string, number>();
  // the first document's parts as they were, before their ids were renumbered
  const original = new Map<string, Uint8Array | null>();
  const originalOf = async (path: string) => {
    if (!original.has(path)) original.set(path, (await base.file(path)?.async("uint8array")) ?? null);
    return original.get(path)!;
  };
  const freeName = (path: string) => {
    const m = /^(.*?)(\d*)(\.[^./]*)?$/.exec(path)!;
    let n = nextNo.get(m[1] + (m[3] ?? "")) ?? Number(m[2] || 1);
    let name: string;
    do name = `${m[1]}${++n}${m[3] ?? ""}`;
    while (names.has(name));
    nextNo.set(m[1] + (m[3] ?? ""), n);
    names.add(name);
    return name;
  };
  const addType = (dest: string, src: string, docCt: Document) => {
    const docOverride = Array.from(docCt.getElementsByTagNameNS(CT_NS, "Override") as unknown as ArrayLike<Element>).find((o) => o.getAttribute("PartName") === `/${src}`);
    if (docOverride) {
      const o = ct.createElementNS(CT_NS, "Override");
      o.setAttribute("PartName", `/${dest}`);
      o.setAttribute("ContentType", docOverride.getAttribute("ContentType") ?? "");
      ct.documentElement.appendChild(o);
      overrides.set(`/${dest}`, o);
      return;
    }
    const ext = dest.slice(dest.lastIndexOf(".") + 1).toLowerCase();
    if (defaults.has(ext)) return;
    const docDefault = Array.from(docCt.getElementsByTagNameNS(CT_NS, "Default") as unknown as ArrayLike<Element>).find((d) => (d.getAttribute("Extension") ?? "").toLowerCase() === ext);
    if (!docDefault) return;
    // Default entries come before Override entries
    const d = ct.createElementNS(CT_NS, "Default");
    d.setAttribute("Extension", ext);
    d.setAttribute("ContentType", docDefault.getAttribute("ContentType") ?? "");
    ct.documentElement.insertBefore(d, ct.documentElement.firstChild);
    defaults.add(ext);
  };

  /**
   * The combined package's path for `src` of a later document: the first document's own part when it
   * and all it links to are identical, else a copy under a new name (with copies of what differs).
   * `edit` changes the XML of a copy (ids that must be unique in the combined file).
   */
  const copyPart = async (zip: JSZip, docCt: Document, src: string, memo: Map<string, string>, edit?: (root: Element) => void): Promise<string> => {
    const known = memo.get(src);
    if (known) return known;
    memo.set(src, src); // a part linking back to itself
    const bytes = await zip.file(src)?.async("uint8array");
    if (!bytes) return src;
    const rels = readRels(await zip.file(relsPath(src))?.async("string"));
    let changed = false;
    for (const r of rels) {
      if (r.external) continue;
      const child = resolveTarget(src, r.target);
      const dest = await copyPart(zip, docCt, child, memo);
      if (dest === child) continue;
      // copies keep the folder, only the file name changes
      r.target = r.target.slice(0, r.target.length - child.slice(child.lastIndexOf("/") + 1).length) + dest.slice(dest.lastIndexOf("/") + 1);
      changed = true;
    }
    const first = await originalOf(src);
    const firstRels = await originalOf(relsPath(src));
    const ownRels = await zip.file(relsPath(src))?.async("uint8array");
    const sameRels = ownRels && firstRels ? sameBytes(ownRels, firstRels) : !ownRels && !firstRels;
    const xml = edit ? new TextDecoder().decode(bytes) : "";
    // a "number of pages" field points at this document's own end: such a part is never shared
    if (!changed && first && sameBytes(first, bytes) && sameRels && !/NUMPAGES/i.test(xml)) return src;
    const dest = freeName(src);
    memo.set(src, dest);
    if (edit) {
      const doc = parseXml(xml);
      edit(doc.documentElement);
      base.file(dest, serializeXml(doc));
    } else base.file(dest, bytes);
    if (rels.length) base.file(relsPath(dest), relsXml(rels));
    addType(dest, src, docCt);
    return dest;
  };

  /** XML parts of the combined file changed in place (the first document's headers and notes). */
  const edited = new Map<string, Document>();
  const editedPart = async (path: string) => {
    if (!edited.has(path)) {
      await originalOf(path);
      edited.set(path, parseXml(await base.file(path)!.async("string")));
    }
    return edited.get(path)!;
  };

  /** Foot/endnotes live in one part per file: later documents' notes are added to it under new ids. */
  const notes = { footnote: { type: "footnotes", maxId: -1 }, endnote: { type: "endnotes", maxId: -1 } };
  const notesPathOf = (type: string) => {
    const r = docRels.find((x) => x.type.endsWith(`/${type}`));
    return r ? resolveTarget("word/document.xml", r.target) : null;
  };
  const notesRels = new Map<string, Rel[]>();

  return {
    async bring(zip: JSZip, doc: Document, index: number, prepare: (root: Element, i: number, pages: boolean) => void) {
      const ownRels = index === 0 ? docRels : readRels(await zip.file(DOC_RELS)?.async("string"));
      const byId = new Map(ownRels.map((r) => [r.id, r]));
      const refs = [...descendantsW(doc, "headerReference"), ...descendantsW(doc, "footerReference")];
      if (index === 0) {
        // the first document keeps its parts; their drawing and bookmark ids join the combined numbering
        const paths = new Set<string>();
        for (const ref of refs) {
          const r = byId.get(ref.getAttributeNS(R_NS, "id") ?? "");
          if (r && !r.external) paths.add(resolveTarget("word/document.xml", r.target));
        }
        for (const path of paths) if (base.file(path)) prepare((await editedPart(path)).documentElement, 0, true);
        return;
      }
      const docCt = parseXml(await zip.file("[Content_Types].xml")!.async("string"));
      const memo = new Map<string, string>();
      const newIds = new Map<string, string>();
      for (const ref of refs) {
        const id = ref.getAttributeNS(R_NS, "id") ?? "";
        const rel = byId.get(id);
        if (!rel || rel.external) continue;
        if (!newIds.has(id)) {
          const src = resolveTarget("word/document.xml", rel.target);
          const dest = await copyPart(zip, docCt, src, memo, (root) => prepare(root, index, true));
          let target = docRels.find((r) => !r.external && resolveTarget("word/document.xml", r.target) === dest);
          if (!target) {
            target = { id: nextRelId(docRels), type: rel.type, target: dest.replace(/^word\//, ""), external: false };
            docRels.push(target);
          }
          newIds.set(id, target.id);
        }
        ref.setAttributeNS(R_NS, "r:id", newIds.get(id)!);
      }
      for (const [kind, n] of Object.entries(notes)) {
        const refEls = descendantsW(doc, `${kind}Reference`);
        if (!refEls.length) continue;
        const path = notesPathOf(n.type);
        const ownRel = ownRels.find((x) => x.type.endsWith(`/${n.type}`));
        if (!path || !ownRel || !base.file(path)) continue;
        const ownPath = resolveTarget("word/document.xml", ownRel.target);
        const bytes = await zip.file(ownPath)?.async("uint8array");
        const first = await originalOf(path);
        if (!bytes || (first && sameBytes(first, bytes))) continue;
        const target = await editedPart(path);
        if (n.maxId < 0) for (const el of descendantsW(target, kind)) n.maxId = Math.max(n.maxId, Number(wAttr(el, "id")) || 0);
        if (!notesRels.has(path)) notesRels.set(path, readRels(await base.file(relsPath(path))?.async("string")));
        const tRels = notesRels.get(path)!;
        const srcRels = new Map(readRels(await zip.file(relsPath(ownPath))?.async("string")).map((r) => [r.id, r]));
        const src = parseXml(new TextDecoder().decode(bytes));
        const byNoteId = new Map(descendantsW(src, kind).map((el) => [wAttr(el, "id") ?? "", el]));
        const remap = new Map<string, string>();
        for (const ref of refEls) {
          const old = wAttr(ref, "id") ?? "";
          if (!remap.has(old)) {
            const note = byNoteId.get(old);
            if (!note) continue;
            const copy = target.importNode(note, true) as Element;
            const newId = String(++n.maxId);
            setWAttr(copy, "id", newId);
            // links and pictures inside the note point at the notes part's relationships
            for (const el of [copy, ...(Array.from(copy.getElementsByTagName("*") as unknown as ArrayLike<Element>))])
              for (const a of Array.from(el.attributes as unknown as ArrayLike<Attr>)) {
                if (a.namespaceURI !== R_NS) continue;
                const r = srcRels.get(a.value);
                if (!r) continue;
                let t = r.target;
                if (!r.external) {
                  const child = resolveTarget(ownPath, r.target);
                  const dest = await copyPart(zip, docCt, child, memo);
                  t = r.target.slice(0, r.target.length - child.slice(child.lastIndexOf("/") + 1).length) + dest.slice(dest.lastIndexOf("/") + 1);
                }
                const rel = { id: nextRelId(tRels), type: r.type, target: t, external: r.external };
                tRels.push(rel);
                el.setAttributeNS(R_NS, a.name, rel.id);
              }
            prepare(copy, index, false);
            target.documentElement.appendChild(copy);
            remap.set(old, newId);
          }
          setWAttr(ref, "id", remap.get(old)!);
        }
      }
    },
    save() {
      base.file(DOC_RELS, relsXml(docRels));
      base.file("[Content_Types].xml", serializeXml(ct));
      for (const [path, doc] of edited) base.file(path, serializeXml(doc));
      for (const [path, rels] of notesRels) base.file(relsPath(path), relsXml(rels));
    },
  };
}

/** The list (numId, ilvl) each paragraph style gives its paragraphs, following basedOn. */
async function styleNumbering(zip: JSZip): Promise<{ defaultId: string | null; of: (styleId: string) => { numId: string; ilvl: string | null } | null }> {
  const xml = await zip.file("word/styles.xml")?.async("string");
  const styles = new Map<string, Element>();
  let defaultId: string | null = null;
  if (xml)
    for (const st of descendantsW(parseXml(xml), "style")) {
      if (wAttr(st, "type") !== "paragraph") continue;
      const id = wAttr(st, "styleId") ?? "";
      styles.set(id, st);
      if (wAttr(st, "default") === "1" || wAttr(st, "default") === "true") defaultId = id;
    }
  const memo = new Map<string, { numId: string; ilvl: string | null } | null>();
  const of = (styleId: string) => {
    if (memo.has(styleId)) return memo.get(styleId)!;
    let numId: string | null = null;
    let ilvl: string | null = null;
    const seen = new Set<string>();
    for (let id: string | null = styleId; id && !seen.has(id) && styles.has(id); id = wAttr(childW(styles.get(id)!, "basedOn"), "val")) {
      seen.add(id);
      const numPr = childW(childW(styles.get(id)!, "pPr"), "numPr");
      numId ??= wAttr(childW(numPr, "numId"), "val");
      ilvl ??= wAttr(childW(numPr, "ilvl"), "val");
    }
    // numId 0 switches numbering off
    const list = numId && numId !== "0" ? { numId, ilvl } : null;
    memo.set(styleId, list);
    return list;
  };
  return { defaultId, of };
}

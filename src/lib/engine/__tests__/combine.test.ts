/** combineDocx on small hand-built packages (no LibreOffice, no sample files). */
import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { combineDocx } from "../fill/combine";
import { parseXml } from "../xml";

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const T = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
const P = (s: string, pPr = "") => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${T(s)}</w:p>`;
const SECT = (refs = "") => `<w:sectPr>${refs}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>`;
const PIC = (rid: string) => `<w:r><w:drawing><wp:inline><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

type Pkg = { body: string; parts?: Record<string, string | Uint8Array>; rels?: string[]; types?: string[] };

/** The smallest .docx Word opens: content types, package rels, document and its rels, plus `parts`. */
async function docx({ body, parts = {}, rels = [], types = [] }: Pkg): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${types.join("")}</Types>`,
  );
  zip.file("_rels/.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `${XML}<w:document ${NS}><w:body>${body}</w:body></w:document>`);
  zip.file("word/_rels/document.xml.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`);
  for (const [k, v] of Object.entries(parts)) zip.file(k, v);
  return zip.generateAsync({ type: "uint8array" });
}

const rel = (id: string, type: string, target: string, external = false) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ""}/>`;
const override = (part: string, type: string) => `<Override PartName="/word/${part}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`;

async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const text = async (name: string) => {
    const f = zip.file(name);
    assert.ok(f, `${name} in package`);
    const xml = await f.async("string");
    parseXml(xml); // well-formed
    return xml;
  };
  const rels = async (part: string) => {
    const i = part.lastIndexOf("/");
    const xml = await text(`${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`);
    return new Map([...xml.matchAll(/<Relationship Id="([^"]+)" Type="[^"]+" Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  };
  return { zip, text, rels };
}

/** Every r:id / r:embed in a part has a relationship, and every internal target is in the package. */
async function assertLinksResolve(pkg: Awaited<ReturnType<typeof open>>, part: string) {
  const xml = await pkg.text(part);
  const ids = [...xml.matchAll(/r:(?:id|embed)="([^"]+)"/g)].map((m) => m[1]);
  if (!ids.length) return;
  const rels = await pkg.rels(part);
  for (const id of ids) {
    const target = rels.get(id);
    assert.ok(target, `${part}: ${id} has a relationship`);
    if (!/^https?:/.test(target)) assert.ok(pkg.zip.file(`${part.slice(0, part.lastIndexOf("/"))}/${target}`), `${part}: ${target} exists`);
  }
}

test("each document keeps its own header, footer and footnote values; identical ones are shared", async () => {
  const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, n]);
  const make = (name: string, roll: string, logo: number) =>
    docx({
      body: `${P("Hall Ticket")}<w:p>${T("See note")}<w:r><w:footnoteReference w:id="1"/></w:r></w:p>${SECT('<w:headerReference w:type="default" r:id="rId7"/><w:footerReference w:type="default" r:id="rId8"/>')}`,
      parts: {
        "word/header1.xml": `${XML}<w:hdr ${NS}><w:p>${PIC("rId1")}${T(`Student Name: ${name}`)}</w:p></w:hdr>`,
        "word/_rels/header1.xml.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel("rId1", "image", "media/image1.png")}${rel("rId2", "hyperlink", "https://example.test", true)}</Relationships>`,
        "word/media/image1.png": png(logo),
        "word/footer1.xml": `${XML}<w:ftr ${NS}>${P(`Roll No: ${roll}`)}</w:ftr>`,
        "word/footnotes.xml": `${XML}<w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote><w:footnote w:id="1">${P(`Father of ${name}`)}</w:footnote></w:footnotes>`,
      },
      rels: [rel("rId7", "header", "header1.xml"), rel("rId8", "footer", "footer1.xml"), rel("rId9", "footnotes", "footnotes.xml")],
      types: ['<Default Extension="png" ContentType="image/png"/>', override("header1.xml", "header"), override("footer1.xml", "footer"), override("footnotes.xml", "footnotes")],
    });
  // the third document has the first one's values: its parts are shared, not copied; the second has its own logo
  const out = await open(await combineDocx([await make("Asha", "101", 1), await make("Bela", "102", 2), await make("Asha", "101", 1)]));
  const doc = await out.text("word/document.xml");
  const docRels = await out.rels("word/document.xml");
  const targets = (kind: string) => [...doc.matchAll(new RegExp(`<w:${kind}Reference w:type="default" r:id="([^"]+)"/>`, "g"))].map((m) => docRels.get(m[1]));
  const headers = targets("header");
  const footers = targets("footer");
  assert.equal(headers.length, 3);
  assert.equal(headers[0], "header1.xml");
  assert.equal(headers[2], "header1.xml", "identical header shared");
  assert.notEqual(headers[1], "header1.xml");
  assert.deepEqual([footers[0], footers[2]], ["footer1.xml", "footer1.xml"]);
  assert.match(await out.text(`word/${headers[1]}`), /Student Name: Bela/);
  assert.match(await out.text(`word/${footers[1]}`), /Roll No: 102/);
  assert.match(await out.text("word/header1.xml"), /Student Name: Asha/);

  const types = await out.text("[Content_Types].xml");
  for (const part of [headers[1], footers[1]]) assert.match(types, new RegExp(`PartName="/word/${part}"`), `${part} has a content type`);
  for (const part of ["word/document.xml", `word/${headers[1]}`, "word/header1.xml", "word/footnotes.xml"]) await assertLinksResolve(out, part);
  // the second logo differs: copied under a new name; the hyperlink stays external
  const h2Rels = await out.rels(`word/${headers[1]}`);
  assert.notEqual(h2Rels.get("rId1"), "media/image1.png");
  assert.deepEqual([...(await out.zip.file(`word/${h2Rels.get("rId1")}`)!.async("uint8array"))], [...png(2)]);
  assert.equal(h2Rels.get("rId2"), "https://example.test");
  assert.equal(new Set([...docRels.keys()]).size, docRels.size);
  // drawings in headers get ids unique in the whole file
  const docPrIds = await Promise.all(["word/header1.xml", `word/${headers[1]}`].map(async (p) => /<wp:docPr id="(\d+)"/.exec(await out.text(p))![1]));
  assert.notEqual(docPrIds[0], docPrIds[1]);

  // footnotes: one part; the second document's note is added under a new id, the third shares the first's
  const refs = [...doc.matchAll(/<w:footnoteReference w:id="(\d+)"\/>/g)].map((m) => m[1]);
  assert.equal(refs[0], "1");
  assert.equal(refs[2], "1");
  assert.notEqual(refs[1], "1");
  const notes = await out.text("word/footnotes.xml");
  assert.match(notes, new RegExp(`<w:footnote w:id="${refs[1]}"><w:p><w:r><w:t xml:space="preserve">Father of Bela`));
  assert.equal(out.zip.file(/footnotes\d+\.xml$/).length, 0, "still one footnotes part");
});

test("page numbers restart in each document and 'of N' counts that document's pages", async () => {
  const field = (instr: string) =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${instr}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${T("1")}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `${XML}<w:ftr ${NS}><w:p>${T("Page ")}${field(" PAGE ")}${T(" of ")}${field(" NUMPAGES ")}</w:p></w:ftr>`;
  // two sections of its own: a portrait page, then a landscape annexure with its own number format
  const sect = (extra: string) => SECT('<w:footerReference w:type="default" r:id="rId8"/>').replace("<w:cols", `${extra}<w:cols`);
  const make = (name: string) =>
    docx({
      body: `${P(`Student Name: ${name}`)}<w:p><w:pPr>${sect("")}</w:pPr>${T("Total pages: ")}<w:fldSimple w:instr=" NUMPAGES \\* Arabic "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>${P("Annexure")}${sect('<w:pgNumType w:fmt="lowerRoman"/>')}`,
      parts: { "word/footer1.xml": footer },
      rels: [rel("rId8", "footer", "footer1.xml")],
      types: [override("footer1.xml", "footer")],
    });
  const out = await open(await combineDocx(await Promise.all(["Asha", "Bela", "Ravi"].map(make))));
  const doc = await out.text("word/document.xml");
  const sects = [...doc.matchAll(/<w:sectPr>.*?<\/w:sectPr>/g)].map((m) => m[0]);
  assert.equal(sects.length, 6);
  // each document's first section starts at 1, in its place in sectPr (after pgMar, before cols); its second continues
  for (const i of [2, 4]) assert.match(sects[i], /<w:pgMar [^>]*\/><w:pgNumType w:start="1"\/><w:cols /, `section ${i + 1}`);
  for (const i of [1, 3, 5]) assert.match(sects[i], /<w:pgNumType w:fmt="lowerRoman"\/>/, `section ${i + 1} keeps its format, no restart`);

  // "of N" points at a bookmark closing each document, in the body and in each document's own footer
  const ends = [...doc.matchAll(/<w:bookmarkStart w:id="(\d+)" w:name="(_DocfitEnd\d)"\/><w:bookmarkEnd w:id="(\d+)"\/>/g)];
  assert.deepEqual(ends.map((m) => m[2]), ["_DocfitEnd1", "_DocfitEnd2", "_DocfitEnd3"]);
  for (const m of ends) assert.equal(m[1], m[3]);
  assert.equal(new Set([...doc.matchAll(/<w:bookmarkStart w:id="(\d+)"/g)].map((m) => m[1])).size, [...doc.matchAll(/<w:bookmarkStart /g)].length, "unique bookmark ids");
  // the bookmark is in the last paragraph of each document (the one ending its last section)
  for (const i of [1, 2, 3]) assert.match(doc, new RegExp(`Annexure</w:t></w:r><w:bookmarkStart w:id="\\d+" w:name="_DocfitEnd${i}"/>`), `end of document ${i}`);
  assert.deepEqual([...doc.matchAll(/w:instr=" ([^"]*) "/g)].map((m) => m[1]), [1, 2, 3].map((i) => `PAGEREF _DocfitEnd${i} \\* Arabic`));
  assert.ok(!/NUMPAGES/.test(doc));
  const docRels = await out.rels("word/document.xml");
  const footers = [...doc.matchAll(/<w:footerReference w:type="default" r:id="([^"]+)"\/>/g)].map((m) => docRels.get(m[1])!);
  assert.equal(footers.length, 6);
  for (let i = 0; i < 3; i++) {
    assert.equal(footers[2 * i], footers[2 * i + 1], "one footer per document");
    const xml = await out.text(`word/${footers[2 * i]}`);
    assert.match(xml, new RegExp(`> PAGEREF _DocfitEnd${i + 1} </w:instrText>`));
    assert.match(xml, /> PAGE </);
  }
  assert.equal(new Set(footers).size, 3);
});

test("lists numbered by their paragraph style restart in each document", async () => {
  const styles = `${XML}<w:styles ${NS}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="5"/></w:numPr></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Steps"><w:name w:val="Steps"/><w:basedOn w:val="ListNumber"/></w:style><w:style w:type="paragraph" w:styleId="ListNumber2"><w:name w:val="List Number 2"/><w:basedOn w:val="ListNumber"/></w:style></w:styles>`;
  const lvl = (i: number, style = "") => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="decimal"/>${style ? `<w:pStyle w:val="${style}"/>` : ""}<w:lvlText w:val="%${i + 1}."/></w:lvl>`;
  const numbering = `${XML}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0">${lvl(0, "ListNumber")}${lvl(1, "ListNumber2")}</w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const body =
    P("Rules") +
    P("Bring this card", '<w:pStyle w:val="ListNumber"/><w:keepNext/><w:jc w:val="left"/>') +
    P("No phones", '<w:pStyle w:val="Steps"/>') + // numbering through basedOn
    P("Sub point", '<w:pStyle w:val="ListNumber2"/>') + // level linked to the style in the list
    `<w:tbl><w:tr><w:tc>${P("In a cell", '<w:pStyle w:val="ListNumber"/>')}</w:tc></w:tr></w:tbl>` +
    P("Not numbered", '<w:pStyle w:val="ListNumber"/><w:numPr><w:numId w:val="0"/></w:numPr>') +
    SECT();
  const make = () =>
    docx({
      body,
      parts: { "word/styles.xml": styles, "word/numbering.xml": numbering },
      rels: [rel("rId1", "styles", "styles.xml"), rel("rId2", "numbering", "numbering.xml")],
      types: [override("styles.xml", "styles"), override("numbering.xml", "numbering")],
    });
  const out = await open(await combineDocx([await make(), await make(), await make()]));
  const doc = await out.text("word/document.xml");
  const pPrOf = (text: string) => [...doc.matchAll(new RegExp(`<w:pPr>((?:(?!<w:pPr>).)*?)</w:pPr><w:r><w:t xml:space="preserve">${text}<`, "g"))].map((m) => m[1]);
  const listOf = (pPr: string) => /<w:numPr><w:ilvl w:val="(\d)"\/><w:numId w:val="(\d+)"\/><\/w:numPr>/.exec(pPr)?.slice(1);

  // the first document is as it was: its lists come from the styles
  for (const text of ["Bring this card", "No phones", "Sub point", "In a cell"]) assert.ok(!pPrOf(text)[0].includes("numPr"), `${text} in document 1`);
  const numIds = new Set<string>();
  for (const d of [1, 2]) {
    const lists = ["Bring this card", "No phones", "Sub point", "In a cell"].map((text) => listOf(pPrOf(text)[d]));
    for (const l of lists) assert.ok(l, `document ${d + 1}: list written on the paragraph`);
    assert.deepEqual(lists.map((l) => l![0]), ["0", "0", "1", "0"], "levels");
    assert.equal(new Set(lists.map((l) => l![1])).size, 1, "one list per document");
    assert.notEqual(lists[0]![1], "5");
    numIds.add(lists[0]![1]);
    // numPr in its place in pPr: after pStyle and keepNext, before jc
    assert.match(pPrOf("Bring this card")[d], /^<w:pStyle w:val="ListNumber"\/><w:keepNext\/><w:numPr>.*<\/w:numPr><w:jc w:val="left"\/>$/);
    assert.match(pPrOf("Not numbered")[d], /^<w:pStyle w:val="ListNumber"\/><w:numPr><w:numId w:val="0"\/><\/w:numPr>(<w:sectPr>|$)/, "numbering switched off stays off");
  }
  assert.equal(numIds.size, 2, "each later document has its own list");
  const numberingOut = await out.text("word/numbering.xml");
  for (const n of numIds) assert.match(numberingOut, new RegExp(`<w:num w:numId="${n}"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/>`));
});

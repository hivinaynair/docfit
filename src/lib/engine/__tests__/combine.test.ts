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

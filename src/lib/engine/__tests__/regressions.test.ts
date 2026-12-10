/** Regression tests for engine review findings (no AI, no LibreOffice). */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { FilledDocument, Match, Spreadsheet } from "@/lib/project/types";
import { CHAT_INSTRUCTIONS } from "../chat";
import type { ChatContext } from "../contract";
import { engine } from "../index";
import { validateMatches } from "../match";
import { fillRatio, findIssues } from "../review/issues";
import { readSpreadsheet, setHeaderRow } from "../sheet/read";
import { buildAnalysis, type EngineAnalysis } from "../template/analysis";
import { measureCandidates } from "../template/capacity";
import { analyzeXml } from "../template/detect";
import { contentProblem } from "../template/read";
import { analyzePackage, fingerprint, openDocx } from "../template/docx";
import type { CandidateLabel } from "../template/label";
import { pageGeometry } from "../template/layout";
import { classList, documentsFor } from "./helpers/docs";
import { TEMPLATES, oracleTemplate } from "./helpers/oracle";
import { renderMany } from "./helpers/render";
import { restoreAi, stubAi } from "./helpers/stub-ai";

type SpreadsheetWithSkipped = Required<Spreadsheet>;

after(restoreAi);

/* ---------------------------------------------------------------- helpers */

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const SECT = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';
const r = (t: string, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const p = (...runs: string[]) => `<w:p>${runs.join("")}</w:p>`;
const line = (s: string) => `<w:document ${NS}><w:body>${p(r(s))}</w:body></w:document>`;

/** A .docx from a sample template's package with this body (and extra parts). */
async function makeDocx(body: string, extra: Record<string, string> = {}): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, "ht05_colon_only.docx")));
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${SECT}</w:body></w:document>`);
  for (const [k, v] of Object.entries(extra)) zip.file(k, v);
  return zip.generateAsync({ type: "uint8array" });
}

/** Analysis with every candidate a "fill" place (what the AI would mostly answer). */
async function analyse(bytes: Uint8Array, label?: (id: string) => Partial<CandidateLabel>): Promise<EngineAnalysis> {
  const o = await openDocx(bytes, "docx");
  if (!o.ok) throw new Error(o.detail);
  const pa = analyzePackage(o.pkg);
  const page = pageGeometry(pa.main.body);
  const labels: CandidateLabel[] = pa.candidates.map((c) => ({ id: c.id, action: "fill", label: c.hint || c.id, kind: "text", ...label?.(c.id) }));
  return buildAnalysis({
    fingerprint: fingerprint(o.pkg.documentXml),
    pageSize: page.size,
    pageCount: 1,
    candidates: pa.candidates,
    labels,
    metrics: new Map(pa.all.flatMap(({ a }) => [...measureCandidates(a, o.pkg.styles, page)])),
    rendered: pa.rendered,
  });
}

async function fill(bytes: Uint8Array, analysis: EngineAnalysis, values: Record<string, string>) {
  return engine.fillDocument({ templateDocx: bytes, analysis, values, styles: {}, labels: {} });
}

const part = async (docx: Uint8Array, name = "word/document.xml") => (await JSZip.loadAsync(docx)).file(name)!.async("string");
const texts = (xml: string) => [...xml.matchAll(/<w:t[^>]*>([^<]*)/g)].map((m) => m[1]).join("");
const ids = (a: EngineAnalysis) => a.places.map((x) => x.id);

/* ---------------------------------------------------------------- detection */

test("label_colon: values on single-space lines stay with their own label", () => {
  const cases: [string, [string, string][]][] = [
    ["Name: Riya Patil Roll No: 1042", [["Name", "Riya Patil"], ["Roll No", "1042"]]],
    ["Std: 10 Div: B Roll No: 12", [["Std", "10"], ["Div", "B"], ["Roll No", "12"]]],
  ];
  for (const [s, want] of cases) {
    const a = analyzeXml(line(s));
    assert.deepEqual(
      a.candidates.map((c) => [c.hint, c.text]),
      want,
      s,
    );
  }
});

test("single-space blanks: one candidate per blank, clean prompt, value printed once", async () => {
  const a = analyzeXml(line("Name: ______ Class: ______"));
  assert.deepEqual(
    a.candidates.map((c) => [c.rule, c.hint]),
    [
      ["leader", "Name"],
      ["leader", "Class"],
    ],
  );
  assert.equal(a.rendered.trim(), "Name: ⟦B1⟧ Class: ⟦B2⟧");

  const bytes = await makeDocx(p(r("Std: ____ Div: ____ Roll No: ____")));
  const an = await analyse(bytes);
  const out = await fill(bytes, an, Object.fromEntries(ids(an).map((id, i) => [id, ["10", "B", "12"][i]])));
  assert.equal(texts(await part(out)), "Std: 10 Div: B Roll No: 12");
});

test("date masks are one place: __/__/____ and ..../..../........", async () => {
  for (const s of ["Date of Birth: __/__/____", "DOB: ..../..../........"]) {
    const bytes = await makeDocx(p(r(s)));
    const an = await analyse(bytes);
    assert.equal(an.places.length, 1, s);
    const out = await fill(bytes, an, { [an.places[0].id]: "14/03/2011" });
    assert.equal(texts(await part(out)), `${s.split(":")[0]}: 14/03/2011`);
  }
});

test("capacity: a blank before a default tab stop is not one character", async () => {
  const an = await analyse(await makeDocx(p(r("Name:"), "<w:r><w:tab/></w:r>", r("Roll No:"))));
  assert.ok(an.places[0].capacity! > 10, `capacity ${an.places[0].capacity}`);
  const issues = engine.findIssues({
    template: { file: { name: "t.docx", size: 1, ext: "docx" }, pageCount: 1, pageSize: "A4", places: [] },
    analysis: an,
    spreadsheet: {} as Spreadsheet,
    matches: [],
    documents: [{ id: "d1", rowIndex: 0, values: { [an.places[0].id]: "Asha Rao" }, pageCount: 1, styles: {} }],
    pageCounts: [1],
  });
  assert.deepEqual(issues, []);
});

/* ---------------------------------------------------------------- filling */

test("MERGEFIELD: the field is replaced by the value, and mail merge settings are dropped", async () => {
  const simple = `<w:p>${r("Name: ")}<w:fldSimple w:instr=" MERGEFIELD Student_Name "><w:r><w:t>«Student_Name»</w:t></w:r></w:fldSimple></w:p>`;
  const complex = `<w:p>${r("Roll: ")}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> MERGEFIELD Roll </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>«Roll»</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
  const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, "ht05_colon_only.docx")));
  const settings = (await zip.file("word/settings.xml")!.async("string")).replace(
    /(<w:settings[^>]*>)/,
    '$1<w:mailMerge><w:mainDocumentType w:val="formLetters"/><w:dataType w:val="native"/></w:mailMerge>',
  );
  const bytes = await makeDocx(simple + complex, { "word/settings.xml": settings });
  const an = await analyse(bytes);
  const out = await fill(bytes, an, Object.fromEntries(ids(an).map((id, i) => [id, ["Asha Rao", "42"][i]])));
  const xml = await part(out);
  assert.equal(texts(xml), "Name: Asha RaoRoll: 42");
  assert.ok(!/fldSimple|fldChar|instrText/.test(xml), "no field left");
  assert.ok(!(await part(out, "word/settings.xml")).includes("mailMerge"));
});

test("placeholders in headers are found and filled; the document's ids come first", async () => {
  const hdr = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${p(r("Hall ticket: {{Roll No}}"))}</w:hdr>`;
  const bytes = await makeDocx(p(r("Name: {{Student Name}}")), { "word/header1.xml": hdr });
  const an = await analyse(bytes);
  assert.deepEqual(
    an.candidates.map((c) => [c.id, c.text]),
    [
      ["B1", "{{Student Name}}"],
      ["B2", "{{Roll No}}"],
    ],
  );
  assert.match(an.rendered, /\[header\]\nHall ticket: ⟦B2: \{\{Roll No\}\}⟧/);
  const out = await fill(bytes, an, { B1: "Asha", B2: "1042" });
  assert.equal(texts(await part(out)), "Name: Asha");
  assert.equal(texts(await part(out, "word/header1.xml")), "Hall ticket: 1042");
});

test("a value cell inside a content control is replaced, not appended to", async () => {
  const tbl = `<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="6000"/></w:tblGrid><w:tr><w:tc>${p(r("Name"))}</w:tc><w:tc><w:sdt><w:sdtPr/><w:sdtContent>${p(r("Riya Patil"))}</w:sdtContent></w:sdt></w:tc></w:tr></w:tbl>`;
  const bytes = await makeDocx(tbl + p());
  const an = await analyse(bytes);
  const out = await fill(bytes, an, { [an.places[0].id]: "Asha Rao" });
  assert.equal(texts(await part(out)), "NameAsha Rao");
});

test("control characters in values never reach the XML; a vertical tab is a line break", async () => {
  const bytes = await makeDocx(p(r("Name: ____________")));
  const an = await analyse(bytes);
  const xml = await part(await fill(bytes, an, { [an.places[0].id]: "Asha\u000bRao\u0001\u001f" }));
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(xml));
  assert.match(xml, /Asha<\/w:t><w:br\/><w:t xml:space="preserve">Rao</);
});

test("an analysis whose candidates no longer match the template is refused", async () => {
  const bytes = await makeDocx(p(r("Name: ______ Class: ______")));
  const an = await analyse(bytes);
  const stale: EngineAnalysis = { ...an, candidates: an.candidates.map((c) => (c.id === "B1" ? { ...c, start: c.start! + 1 } : c)) };
  await assert.rejects(fill(bytes, stale, { B1: "x" }), /out of date/);
});

/* ---------------------------------------------------------------- combining */

test("combineDocx: lists restart per student, bookmark ids pair up, Devanagari font declared", async () => {
  const num = '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>';
  const body = p(r("Name: ______")) + `<w:p>${num}<w:bookmarkStart w:id="0" w:name="instr"/>${r("Bring this card")}</w:p><w:p>${num}${r("No phones")}<w:bookmarkEnd w:id="0"/></w:p>`;
  const bytes = await makeDocx(body);
  const an = await analyse(bytes);
  const id = an.places[0].id;
  const docs = await Promise.all(["Asha", "आशा", "Ravi"].map((v) => fill(bytes, an, { [id]: v })));
  assert.ok(!(await part(docs[0], "word/fontTable.xml")).includes("Noto Sans Devanagari"));
  const out = await engine.combineDocx(docs);
  const xml = await part(out);
  const numIds = [...xml.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((m) => m[1]);
  assert.equal(new Set(numIds).size, 3, `one list per student: ${numIds}`);
  const numbering = await part(out, "word/numbering.xml");
  for (const n of new Set(numIds.slice(2))) assert.match(numbering, new RegExp(`<w:num w:numId="${n}"><w:abstractNumId w:val="\\d+"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/>`));
  const starts = [...xml.matchAll(/<w:bookmarkStart w:id="(\d+)" w:name="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  const ends = [...xml.matchAll(/<w:bookmarkEnd w:id="(\d+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    starts.map((s) => s[0]),
    ends,
  );
  assert.equal(new Set(starts.map((s) => s[1])).size, 3, "unique bookmark names");
  assert.match(await part(out, "word/fontTable.xml"), /w:name="Noto Sans Devanagari"/);
});

/* ---------------------------------------------------------------- spreadsheets */

const xlsxMeta = (b: Uint8Array) => ({ name: "x.xlsx", size: b.length, ext: "xlsx" });
const xlsx = (ws: XLSX.WorkSheet) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "S1");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
};
async function okSheet(b: Uint8Array): Promise<Spreadsheet> {
  const res = await readSpreadsheet(b, xlsxMeta(b));
  assert.equal(res.kind, "ok", JSON.stringify(res));
  return (res as { spreadsheet: Spreadsheet }).spreadsheet;
}

test("built-in short dates read day first; long General numbers keep every digit", async () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Name", "DOB", "Aadhaar"],
    ["Asha", 40616, 123456789012],
  ]);
  ws["B2"].z = XLSX.SSF.get_table()[14];
  const s = await okSheet(xlsx(ws));
  assert.deepEqual(s.rows[0], { A: "Asha", B: "14/03/2011", C: "123456789012" });
});

test("a sheet whose stored dimension is far too big is read from its real cells", async () => {
  const b = xlsx(
    XLSX.utils.aoa_to_sheet([
      ["Name", "Roll"],
      ["Asha", 1],
      ["Ravi", 2],
    ]),
  );
  for (const ref of ["A1:C1048576", "A1:XFD10000"]) {
    const zip = await JSZip.loadAsync(b);
    const name = Object.keys(zip.files).find((n) => /worksheets\/sheet1\.xml$/.test(n))!;
    zip.file(name, (await zip.file(name)!.async("string")).replace(/<dimension ref="[^"]+"\/>/, `<dimension ref="${ref}"/>`));
    const bloated = await zip.generateAsync({ type: "uint8array" });
    const t0 = Date.now();
    const s = await okSheet(bloated);
    assert.equal(s.rows.length, 2, ref);
    assert.ok(Date.now() - t0 < 5000, `${ref} read in ${Date.now() - t0} ms`);
  }
});

test("a header row that repeats a column name is still the header (no student dropped)", async () => {
  const s = await okSheet(
    xlsx(
      XLSX.utils.aoa_to_sheet([
        ["Name", "Subject", "Name"],
        ["Asha Rao", "Maths", "Ravi Rao"],
        ["Mina Shah", "Science", "Kiran Shah"],
      ]),
    ),
  );
  assert.equal(s.headerRow, 1);
  assert.deepEqual(
    s.columns.map((c) => c.name),
    ["Name", "Subject", "Name (2)"],
  );
  assert.equal(s.rows.length, 2);
});

test("setHeaderRow with a missing row number uses the detected header row", async () => {
  const b = xlsx(
    XLSX.utils.aoa_to_sheet([
      ["Name", "Roll"],
      ["Asha", 1],
    ]),
  );
  const s = await setHeaderRow(b, xlsxMeta(b), "0", Number(undefined));
  assert.equal(s.headerRow, 1);
  assert.deepEqual(s.rows, [{ A: "Asha", B: "1" }]);
});

/* ---------------------------------------------------------------- matching, values, chat */

test('join separator "none" writes columns together', async () => {
  const sheet = await classList();
  const div = sheet.columns.find((c) => c.name === "Div")!.id;
  const roll = sheet.columns.find((c) => c.name === "Roll No")!.id;
  const m: Match = { placeId: "P", source: { kind: "join", columnIds: [div, roll], separator: "none" }, unsure: false };
  const row = sheet.rows[0];
  assert.equal(engine.valuesForRow(row, [m], sheet).P, `${row[div]}${row[roll]}`);

  const t = await oracleTemplate("ht01_underscores");
  const place = t.analysis.places[0].id;
  const out = validateMatches(
    {
      matches: t.analysis.places.map((x) =>
        x.id === place
          ? { place_id: x.id, type: "join" as const, columns: ["Div", "Roll No"], separator: "none" as const, text: null, confidence: "high" as const }
          : { place_id: x.id, type: "none" as const, columns: [], separator: null, text: null, confidence: "high" as const },
      ),
    },
    t.analysis,
    sheet,
  );
  assert.ok(Array.isArray(out), String(out));
  assert.deepEqual((out as Match[]).find((x) => x.placeId === place)!.source, { kind: "join", columnIds: [div, roll], separator: "none" });
});

test("chat: renaming a place that has no printed label asks instead of claiming it is done", async () => {
  const t = await oracleTemplate("ht08_tricky");
  const sheet = await classList();
  const { documents } = documentsFor(t, sheet);
  const target = t.analysis.places[0].id;
  const analysis: EngineAnalysis = { ...t.analysis, places: t.analysis.places.map((x) => (x.id === target ? { ...x, printedLabel: undefined } : x)) };
  const context: ChatContext = { template: t.template, analysis, documents, applyTo: "all", history: [] };
  stubAi(() => ({ reply: "Renamed.", ops: [{ type: "set_label", place_id: target, label: "Hall Ticket No." }] }));
  const res = await engine.chat("Rename it to Hall Ticket No.", context);
  assert.deepEqual(res.value.ops, []);
  assert.equal(res.value.reply.kind, "clarify");
});

/* ---------------------------------------------------------------- owner rules: spreadsheet reading */

test("roll numbers are duplicates only within the same class and division", async () => {
  const t = await oracleTemplate("ht01_underscores");
  const sheet = await classList();
  const { matches, documents } = documentsFor(t, sheet);
  const roll = t.placeOf.get("roll_no")!;
  const col = (n: string) => sheet.columns.find((c) => c.name === n)!.id;
  const rollCol = col("Roll No");
  const divCol = col("Div");
  // two students in different divisions share roll no 7; two in the same division share 8
  const rows = sheet.rows.map((r) => ({ ...r }));
  const docs = documents.map((d) => ({ ...d, values: { ...d.values } }));
  const set = (i: number, rollNo: string, div: string) => {
    rows[i][rollCol] = rollNo;
    rows[i][divCol] = div;
    docs[i].values[roll] = rollNo;
  };
  set(0, "7", "A");
  set(1, "7", "B");
  set(2, "8", "A");
  set(3, "8", "A");
  const s2: Spreadsheet = { ...sheet, rows };
  // duplicates are off (CHECK_DUPLICATES); the check itself is kept working
  const dups = (sh: Spreadsheet) =>
    findIssues({ template: t.template, analysis: t.analysis as EngineAnalysis, spreadsheet: sh, matches, documents: docs, pageCounts: docs.map(() => 1) }, { duplicates: true })
      .filter((i) => i.type === "duplicate" && i.placeId === roll)
      .map((i) => i.documentId);
  const scoped = dups(s2);
  assert.ok(!scoped.includes(docs[0].id) && !scoped.includes(docs[1].id), "7 in A and 7 in B are fine");
  assert.ok(scoped.includes(docs[2].id) && scoped.includes(docs[3].id), "8 twice in A is a duplicate");
  // no division column: every equal roll number is a duplicate, as before
  const noDiv: Spreadsheet = { ...s2, columns: s2.columns.filter((c) => c.id !== divCol) };
  const global = dups(noDiv);
  assert.ok(global.includes(docs[0].id) && global.includes(docs[1].id));
});

test("hidden rows are skipped and reported; hidden sheets are not offered", async () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Name", "Div", "Roll"],
    ["Asha", "A", 1],
    ["Ravi", "B", 2],
    ["Mina", "A", 3],
  ]);
  ws["!rows"] = [{}, {}, { hidden: true }];
  const lists = XLSX.utils.aoa_to_sheet([["Div"], ["A"], ["B"], ["C"], ["D"]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Class 10");
  XLSX.utils.book_append_sheet(wb, lists, "Lists");
  wb.Workbook = { Sheets: [{ name: "Class 10", Hidden: 0 }, { name: "Lists", Hidden: 1 }] };
  const b = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  const s = (await okSheet(b)) as SpreadsheetWithSkipped;
  assert.deepEqual(
    s.rows.map((r) => r.A),
    ["Asha", "Mina"],
  );
  assert.deepEqual(s.skippedRows, [{ row: 3, reason: "hidden" }]);
  assert.deepEqual(s.emptyRowNumbers, []);

  // every sheet hidden: fall back to all of them
  wb.Workbook = { Sheets: [{ name: "Class 10", Hidden: 1 }, { name: "Lists", Hidden: 2 }] };
  const all = await readSpreadsheet(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })), xlsxMeta(b));
  assert.equal(all.kind, "pickSheet");
});

test("total and signature lines under the table are skipped, real students are kept", async () => {
  const s = (await okSheet(
    xlsx(
      XLSX.utils.aoa_to_sheet([
        ["Sr", "Name", "Div", "Roll", "Fee"],
        [1, "Asha Rao", "A", 1, 100],
        [2, "Ravi Kumar", "A", 2, 200],
        [3, "Mina"],
        [4, "Kiran Shah", "B", 4, 150],
        [],
        ["Total", "", "", "", 450],
        ["Pune", "05/10/2026"],
        ["Class teacher signature"],
      ]),
    ),
  )) as SpreadsheetWithSkipped;
  assert.deepEqual(
    s.rows.map((r) => r.B),
    ["Asha Rao", "Ravi Kumar", "Mina", "Kiran Shah"],
    "a sparse student inside the table stays",
  );
  assert.deepEqual(s.emptyRowNumbers, [6]);
  assert.deepEqual(s.skippedRows, [
    { row: 7, reason: "total" },
    { row: 8, reason: "total" },
    { row: 9, reason: "total" },
  ]);

  // a last student with few cells right after the others is not a footer
  const s2 = await okSheet(
    xlsx(
      XLSX.utils.aoa_to_sheet([
        ["Sr", "Name", "Div", "Roll"],
        [1, "Asha Rao", "A", 1],
        [2, "Ravi Kumar", "A", 2],
        [3, "Mina"],
      ]),
    ),
  );
  assert.equal(s2.rows.length, 3);
});

test("vertically merged cells are filled down; horizontal merges stay in their first column", async () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Name", "Class", "Roll", "Remarks", ""],
    ["Asha", "10A", 1, "Good", ""],
    ["Ravi", "", 2, "", ""],
    ["Mina", "", 3, "Fine", ""],
  ]);
  ws["!merges"] = [
    { s: { r: 1, c: 1 }, e: { r: 3, c: 1 } },
    { s: { r: 1, c: 3 }, e: { r: 1, c: 4 } },
  ];
  const s = await okSheet(xlsx(ws));
  assert.deepEqual(
    s.rows.map((r) => r.B),
    ["10A", "10A", "10A"],
  );
  assert.deepEqual(
    s.rows.map((r) => r.D),
    ["Good", "", "Fine"],
  );
  assert.equal(s.columns.length, 4, "no column for the empty right half of the horizontal merge");
});

/* ---------------------------------------------------------------- owner rules: new text styles */

test("underline, font and colour styles are written on the value run", async () => {
  const bytes = await makeDocx(p(r("Name: ____________")) + p(r("Roll No: ")) + p(r("नाव: ______")));
  const an = await analyse(bytes);
  const [name, roll, marathi] = ids(an);
  const docx = await engine.fillDocument({
    templateDocx: bytes,
    analysis: an,
    values: { [name]: "Asha Rao", [roll]: "42", [marathi]: "आशा राव" },
    styles: {
      [name]: { underline: false, font: "Courier New", color: "#c93b3b" },
      [roll]: { underline: true, font: "Noto Serif" },
      [marathi]: { font: "Arial", color: "#2457e8" },
    },
    labels: {},
  });
  const xml = await part(docx);
  const runOf = (v: string) => xml.slice(xml.lastIndexOf("<w:r>", xml.indexOf(`>${v}<`)), xml.indexOf(`>${v}<`));
  const a = runOf("Asha Rao");
  assert.ok(!/<w:u /.test(a), "underline off removes the leader's underline");
  assert.match(a, /<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:eastAsia="Courier New" w:cs="Courier New"\/>/);
  assert.match(a, /<w:color w:val="C93B3B"\/>/);
  const b = runOf("42");
  assert.match(b, /<w:u w:val="single"\/>/, "underline on after a bare label");
  assert.match(b, /w:ascii="Noto Serif"/);
  const m = runOf("आशा राव");
  assert.match(m, /w:ascii="Arial"/);
  assert.match(m, /w:cs="Noto Sans Devanagari"/, "Devanagari keeps a Devanagari font");
  assert.match(m, /w:hint="cs"/);
  assert.match(m, /<w:color w:val="2457E8"\/>/);
  // no style: the template's underline for blanks is kept
  const plain = await part(await fill(bytes, an, { [name]: "Asha Rao" }));
  assert.match(plain.slice(plain.lastIndexOf("<w:r>", plain.indexOf(">Asha Rao<")), plain.indexOf(">Asha Rao<")), /<w:u w:val="single"\/>/);

  if (hasSoffice()) {
    const [rendered] = await renderMany([docx]);
    assert.equal(rendered.pageCount, 1, "a styled fill still converts");
  }
});

test("a wider chosen font counts in the fit measure", async () => {
  const bytes = await makeDocx(p(r("Name: ______________")));
  const an = await analyse(bytes);
  const place = an.places[0];
  const value = "a".repeat(place.capacity!);
  const ratio = (style: object) => {
    const docs = [{ id: "d", rowIndex: 0, values: { [place.id]: value }, pageCount: 1, styles: { [place.id]: style } }];
    return engine
      .findIssues({ template: { file: { name: "t", size: 1, ext: "docx" }, pageCount: 1, pageSize: "A4", places: [] }, analysis: an, spreadsheet: {} as Spreadsheet, matches: [], documents: docs, pageCounts: [1] })
      .filter((i) => i.type === "overflow").length;
  };
  assert.equal(ratio({}), 0);
  assert.equal(ratio({ font: "Courier New" }), 1);
});

test("chat set_style carries underline, font and colour, only from the allowed lists", async () => {
  const t = await oracleTemplate("ht08_tricky");
  const sheet = await classList();
  const { documents } = documentsFor(t, sheet);
  const place = t.analysis.places[0].id;
  const context: ChatContext = { template: t.template, analysis: t.analysis, documents, applyTo: "all", history: [] };
  const base = { type: "set_style", place_ids: [place], scope: "all", pages: null, bold: null, italic: null, size_step: null, align: null, fit: null };
  stubAi(() => ({ reply: "Done.", ops: [{ ...base, underline: true, font: "Cambria", color: "#14213d" }] }));
  const r1 = await engine.chat("Underline the names in navy Cambria", context);
  assert.deepEqual(r1.value.ops, [{ op: "set_style", placeIds: [place], documentIds: "all", style: { underline: true, font: "Cambria", color: "#14213d" } }]);
  assert.ok(CHAT_INSTRUCTIONS.includes("Courier New") && CHAT_INSTRUCTIONS.includes("#14213d"), "allowed lists are in the prompt");

  // a font outside the list fails the schema on both models
  stubAi(() => ({ reply: "Done.", ops: [{ ...base, underline: null, font: "Comic Sans MS", color: null }] }));
  const r2 = await engine.chat("Use Comic Sans", context);
  assert.deepEqual(r2.value.ops, []);
});

/* ---------------------------------------------------------------- overflow only where it harms the page */

const TPL = { file: { name: "t.docx", size: 1, ext: "docx" as const }, pageCount: 1, pageSize: "A4", places: [] };
const doc1 = (values: Record<string, string>, styles: FilledDocument["styles"] = {}): FilledDocument => ({ id: "d1", rowIndex: 0, values, pageCount: 1, styles });
const issuesOf = (an: EngineAnalysis, d: FilledDocument) =>
  engine.findIssues({ template: TPL, analysis: an, spreadsheet: {} as Spreadsheet, matches: [], documents: [d], pageCounts: [1] });
/** A value of about `ratio` times the place's one-line capacity. */
const longValue = (an: EngineAnalysis, ratio: number) => "Asha Rao Kulkarni Deshpande Joshi ".repeat(20).slice(0, Math.round(an.places[0].capacity! * ratio)).trim();
const nameCell = (trPr = "", tcPr = "") =>
  `<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid><w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ""}` +
  `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p(r("Student Name"))}</w:tc>` +
  `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/>${tcPr}</w:tcPr><w:p/></w:tc></w:tr></w:tbl>${p(r(""))}`;

test("overflow: a long value in a table cell that can grow is not an issue; an exact-height or no-wrap cell is", async () => {
  const grows = await analyse(await makeDocx(nameCell()));
  assert.equal(grows.places.length, 1);
  assert.equal(grows.places[0].flow, "grows");
  const v = longValue(grows, 1.6);
  assert.ok(fillRatio(grows, grows.places[0], v) > 1, "the value is longer than one line of the cell");
  assert.deepEqual(issuesOf(grows, doc1({ [grows.places[0].id]: v })), []);

  for (const [trPr, tcPr] of [['<w:trHeight w:val="400" w:hRule="exact"/>', ""], ["", "<w:noWrap/>"]]) {
    const an = await analyse(await makeDocx(nameCell(trPr, tcPr)));
    assert.equal(an.places[0].flow, "clips", trPr || tcPr);
    assert.equal(an.places[0].wrappable, true);
    const id = an.places[0].id;
    assert.deepEqual(issuesOf(an, doc1({ [id]: longValue(an, 1.6) })).map((i) => i.type), ["overflow"], trPr || tcPr);
    assert.deepEqual(issuesOf(an, doc1({ [id]: longValue(an, 1.6) }, { [id]: { wrap: true } })), [], "wrap chosen: no longer an issue");
    // wrap lets the row grow
    const bytes = await makeDocx(nameCell(trPr, tcPr));
    const out = await engine.fillDocument({ templateDocx: bytes, analysis: an, values: { [id]: longValue(an, 1.6) }, styles: { [id]: { wrap: true } }, labels: {} });
    const xml = await part(out);
    assert.ok(!xml.includes('w:hRule="exact"') && !xml.includes("<w:noWrap/>"), "row may grow");
  }
});

test("overflow: an underscore blank is an issue; wrap continues the value under itself", async () => {
  const bytes = await makeDocx(p(r("Name of the Student: ______________________")));
  const an = await analyse(bytes);
  const place = an.places[0];
  assert.equal(place.flow, "line");
  assert.equal(place.wrappable, true);
  const v = longValue(an, 1.6);
  assert.deepEqual(issuesOf(an, doc1({ [place.id]: v })).map((i) => i.type), ["overflow"]);
  assert.deepEqual(issuesOf(an, doc1({ [place.id]: v }, { [place.id]: { wrap: true } })), []);
  const xml = await part(await engine.fillDocument({ templateDocx: bytes, analysis: an, values: { [place.id]: v }, styles: { [place.id]: { wrap: true } }, labels: {} }));
  const ind = xml.match(/<w:ind w:left="(\d+)" w:hanging="(\d+)"\/>/);
  assert.ok(ind && Number(ind[1]) > 1000 && ind[1] === ind[2], "hanging indent to the value's start");
  assert.ok(texts(xml).includes(v));

  // a blank with text after it on its line does not wrap cleanly
  const mid = await analyse(await makeDocx(p(r("Name: ______________ Roll No: ____"))));
  assert.equal(mid.places[0].wrappable, false);
});

test("suggestFixes: only the fixes that really work, least destructive first", async () => {
  const an = await analyse(await makeDocx(p(r("Name of the Student: ______________________"))));
  const id = an.places[0].id;
  const issue = { id: `overflow:d1:${id}`, type: "overflow" as const, documentId: "d1", placeId: id };
  const short = "Asha R. Kulkarni";
  const calls = stubAi(() => ({ items: [{ id: "S1", short }] }));

  // fits once shrunk: shrink, wrap, shorten
  let res = await engine.suggestFixes(issue, doc1({ [id]: longValue(an, 1.2) }), an);
  assert.deepEqual(res.value, [{ kind: "shrink" }, { kind: "wrap" }, { kind: "shorten", value: short }]);
  assert.equal(res.usage.length, 1);
  // too long to shrink, fits on two lines: wrap, shorten
  res = await engine.suggestFixes(issue, doc1({ [id]: longValue(an, 1.8) }), an);
  assert.deepEqual(res.value.map((x) => x.kind), ["wrap", "shorten"]);
  // three lines: only shorten
  res = await engine.suggestFixes(issue, doc1({ [id]: longValue(an, 2.6) }), an);
  assert.deepEqual(res.value.map((x) => x.kind), ["shorten"]);
  // already shrunk: shrink is what happens now, not a fix
  res = await engine.suggestFixes(issue, doc1({ [id]: longValue(an, 1.2) }, { [id]: { fit: true } }), an);
  assert.ok(!res.value.some((x) => x.kind === "shrink"));

  // an added page: shrink the longest values, or shorten the longest one
  res = await engine.suggestFixes({ ...issue, type: "extraPage" }, doc1({ [id]: longValue(an, 1.8) }), an);
  assert.deepEqual(res.value, [{ kind: "shrink" }, { kind: "shorten", value: short }]);

  // the AI fails on both models: no shorten, no throw, usage kept
  stubAi(() => {
    throw new Error("no key");
  });
  res = await engine.suggestFixes(issue, doc1({ [id]: longValue(an, 1.8) }), an);
  assert.deepEqual(res.value, [{ kind: "wrap" }]);
  assert.equal(res.usage.length, 2);

  // only a person can fix missing and duplicate
  const n = calls.length;
  for (const type of ["missing", "duplicate"] as const) assert.deepEqual((await engine.suggestFixes({ ...issue, type }, doc1({ [id]: "x" }), an)).value, []);
  assert.equal(calls.length, n);
  restoreAi();
});

test("fixIssues with a chosen fix: shrink, wrap or shorten only", async () => {
  const an = await analyse(await makeDocx(p(r("Name of the Student: ______________________")) + p(r("Address: ________ Roll No: ____"))));
  const [a, b] = an.places;
  assert.equal(a.wrappable, true);
  assert.equal(b.wrappable, false);
  const d = doc1({ [a.id]: longValue(an, 1.8), [b.id]: "Survey No. 46, Paud Road, Kothrud, Pune" });
  const ov = (pl: string) => ({ id: `overflow:d1:${pl}`, type: "overflow" as const, documentId: "d1", placeId: pl });
  const missing = { id: "m", type: "missing" as const, documentId: "d1", placeId: a.id };
  const calls = stubAi((c) => ({ items: (JSON.parse(c.prompt.slice(c.prompt.indexOf("["))) as { id: string }[]).map((x) => ({ id: x.id, short: "Kothrud" })) }));

  let res = await engine.fixIssues([ov(a.id), ov(b.id), missing], [d], an, { kind: "shrink" });
  assert.deepEqual(res.value, [{ op: "fit_text", placeIds: [a.id, b.id], documentIds: ["d1"] }]);
  assert.equal(calls.length, 0, "shrink never calls the AI");

  res = await engine.fixIssues([ov(a.id), ov(b.id), missing], [d], an, { kind: "wrap" });
  assert.deepEqual(res.value, [{ op: "set_style", placeIds: [a.id], documentIds: ["d1"], style: { wrap: true } }], "b cannot wrap: skipped");

  res = await engine.fixIssues([ov(b.id)], [d], an, { kind: "shorten", value: "  Kothrud,\n Pune " });
  assert.deepEqual(res.value, [{ op: "set_value", placeId: b.id, documentId: "d1", value: "Kothrud, Pune" }]);
  assert.equal(calls.length, 0, "the suggested text is used as is");

  res = await engine.fixIssues([ov(a.id), ov(b.id), missing], [d], an, { kind: "shorten" });
  assert.deepEqual(
    res.value.map((o) => o.op === "set_value" && o.placeId),
    [a.id, b.id],
  );
  assert.equal(calls.length, 1);
  restoreAi();
});

/* ---------------------------------------------------------------- place looks */

test("placeLooks: how the template prints each value (bold Arial 11 centred cell; plain underscore blank)", async () => {
  const bold = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:sz w:val="22"/>';
  const cell = (text: string) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${text}</w:tc>`;
  const body =
    `<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid><w:tr>${cell(p(r("Student Name")))}` +
    `${cell(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${r("Riya Patil", bold)}</w:p>`)}</w:tr></w:tbl>` +
    p(r("Roll No: ______________"));
  const an = await analyse(await makeDocx(body));
  assert.equal(an.places.length, 2);
  const looks = engine.placeLooks(an);
  const [cellPlace, blank] = an.places;
  assert.deepEqual(looks[cellPlace.id], { font: "Arial", bold: true, italic: false, underline: false, align: "center", sizes: [9, 10, 10.5, 11, 12, 14, 16] });
  const plain = looks[blank.id];
  assert.equal(plain.bold, false);
  assert.equal(plain.underline, false, "the underscore blank's line is not the value's underline");
  assert.equal(plain.align, "left");
  assert.equal(plain.sizes?.[3], blank.sz! / 2);
  assert.equal(plain.sizes?.length, 7);

  // an analysis stored before looks were kept: sizes only, no guessed font
  const old = { ...an, candidates: an.candidates.map((c) => ({ ...c, look: undefined })) };
  assert.deepEqual(Object.keys(engine.placeLooks(old)[cellPlace.id]), ["sizes"]);
});

function hasSoffice(): boolean {
  try {
    execFileSync(process.env.SOFFICE_PATH || "soffice", ["--version"], { stdio: "ignore", timeout: 60_000 });
    return true;
  } catch {
    return false;
  }
}

test("an empty cell under a \"Label:\" cell is one place, not two", async () => {
  const tc = (inner: string, span = 1) => `<w:tc><w:tcPr><w:tcW w:w="${3000 * span}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}</w:tcPr>${inner}</w:tc>`;
  // a PDF form rebuilt as tables: the label over its blank, and a heading over "₹ | blank"
  const over = `<w:tbl><w:tr>${tc(p(r("Amount in words:")))}</w:tr><w:tr>${tc("<w:p/>")}</w:tr></w:tbl>`;
  const sign = `<w:tbl><w:tr>${tc(p(r("TOTAL NET PAYABLE")), 2)}</w:tr><w:tr>${tc(p(r("₹")))}${tc("<w:p/>")}</w:tr></w:tbl>`;
  const an = await analyse(await makeDocx(over + p() + sign + p()));
  assert.deepEqual(an.places.map((x) => x.label), ["Amount in words:", "TOTAL NET PAYABLE"]);
  const out = await fill(await makeDocx(over + p() + sign + p()), an, { [an.places[0].id]: "Rupees Ten Only", [an.places[1].id]: "10" });
  assert.equal(texts(await part(out)), "Amount in words:Rupees Ten OnlyTOTAL NET PAYABLE₹10");
});

test("a value stays in the container of the text it replaces (content control, link, tracked insertion)", async () => {
  const ins = `<w:p><w:ins w:id="1" w:author="A" w:date="2020-01-01T00:00:00Z">${r("Name: ")}</w:ins></w:p>`;
  const plc = `<w:p>${r("Class: ")}<w:sdt><w:sdtPr><w:showingPlcHdr/><w:text/></w:sdtPr><w:sdtContent>${r("Click here.", '<w:rStyle w:val="PlaceholderText"/><w:color w:val="808080"/>')}</w:sdtContent></w:sdt></w:p>`;
  const bound = `<w:p>${r("Awarded to: ")}<w:sdt><w:sdtPr><w:dataBinding w:xpath="/a[1]" w:storeItemID="{1}"/><w:text/></w:sdtPr><w:sdtContent>${r("[Student Name]")}</w:sdtContent></w:sdt></w:p>`;
  const link = `<w:p>${r("Website ")}<w:hyperlink w:anchor="x">${r("portal")}</w:hyperlink>${r("__________")}</w:p>`;
  const bytes = await makeDocx(ins + plc + bound + link);
  const an = await analyse(bytes);
  assert.equal(an.places.length, 4);
  const xml = await part(await fill(bytes, an, Object.fromEntries(ids(an).map((id) => [id, "Asha"]))));
  assert.match(xml, /<\/w:ins><w:r><w:t xml:space="preserve">Asha</, "after the tracked insertion, not in it");
  assert.match(xml, /<w:sdtPr><w:text\/><\/w:sdtPr><w:sdtContent><w:r><w:t xml:space="preserve">Asha<\/w:t><\/w:r><\/w:sdtContent>/, "inside the control, plain");
  assert.ok(!/showingPlcHdr|dataBinding|PlaceholderText|808080/.test(xml));
  assert.ok(!/<w:hyperlink[^>]*>(?:(?!<\/w:hyperlink>).)*Asha/.test(xml), "not inside the link");
  assert.match(texts(xml), /^Name: AshaClass: AshaAwarded to: AshaWebsite portal Asha_*$/);
});

const fld = (instr: string, result: string) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${instr}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${result}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;

test("mail-merge IF: the condition's field is code, not a place; the IF result survives filling", async () => {
  const iff = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> IF </w:instrText></w:r>${fld(" MERGEFIELD Gender ", r("«Gender»"))}<w:r><w:instrText xml:space="preserve"> = "M" "Sir" "Madam" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r("Sir")}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const bytes = await makeDocx(p(r("Dear "), iff, r(" "), fld(" MERGEFIELD Name ", r("«Name»")), r(",")));
  const an = await analyse(bytes);
  assert.deepEqual(an.candidates.map((c) => c.text), ["«Name»"]);
  assert.equal(analyzeXml(`<w:document ${NS}><w:body>${p(r("Dear "), iff)}</w:body></w:document>`).plain.trim(), "Dear Sir");
  const xml = await part(await fill(bytes, an, { [an.places[0].id]: "Asha" }));
  assert.equal(texts(xml), "Dear «Gender»Sir Asha,"); // «Gender» is the cached result inside the IF's code, not printed
  assert.match(xml, /MERGEFIELD Gender/);
});

test("DATE, PAGE, IF and REF results are not places; MERGEFIELD and FORMTEXT are", async () => {
  const ftr = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${p(r("Page "), fld(" PAGE ", r("1")), r(" of "), fld(" NUMPAGES ", r("1")))}</w:ftr>`;
  const body =
    p(r("Name: "), fld(' MERGEFIELD "Student Name" ', r("«Student Name»"))) +
    p(r("Date: "), fld(' DATE \\@ "dd/MM/yyyy" ', r("01/01/2020"))) +
    p(r("Roll No: "), fld(" FORMTEXT ", r("     "))) +
    p(r("See section "), fld(" REF _Ref1 \\h ", r("4.2")), r(" for details."));
  const an = await analyse(await makeDocx(body, { "word/footer1.xml": ftr }));
  assert.deepEqual(an.candidates.map((c) => [c.hint, c.text]), [["Name", "«Student Name»"], ["Roll No", "     "]]);
});

test("zip bomb: a part that inflates past the cap is too large, even when its header lies", async () => {
  const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, "ht05_colon_only.docx")));
  zip.file("word/document.xml", "<a>" + " ".repeat(70 * 1024 * 1024) + "</a>");
  const honest = Buffer.from(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
  const o = await openDocx(new Uint8Array(honest), "docx");
  assert.ok(!o.ok && o.problem === "tooLarge", o.ok ? "ok" : o.detail);
  // the declared size (central directory and local header) says 100 bytes
  const lying = Buffer.from(honest);
  const name = Buffer.from("word/document.xml");
  for (let i = 0; i < lying.length - 4; i++) {
    const sig = lying.readUInt32LE(i);
    if (sig === 0x02014b50 && lying.subarray(i + 46, i + 46 + name.length).equals(name)) lying.writeUInt32LE(100, i + 24);
    if (sig === 0x04034b50 && lying.subarray(i + 30, i + 30 + name.length).equals(name)) lying.writeUInt32LE(100, i + 22);
  }
  const l = await openDocx(new Uint8Array(lying), "docx");
  assert.ok(!l.ok && l.problem === "tooLarge", l.ok ? "ok" : l.detail);
});

test("document.xml with a UTF-8 byte order mark, or in UTF-16, is read and filled", async () => {
  const xml = `<?xml version="1.0" encoding="UTF-16" standalone="yes"?><w:document ${NS}><w:body>${p(r("Name: ______"))}${SECT}</w:body></w:document>`;
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, "utf16le")]);
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(xml.replace("UTF-16", "UTF-8"))]);
  for (const body of [utf16, bom]) {
    const zip = await JSZip.loadAsync(readFileSync(join(TEMPLATES, "ht05_colon_only.docx")));
    zip.file("word/document.xml", body);
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const an = await analyse(bytes);
    assert.equal(an.places.length, 1);
    const out = await part(await fill(bytes, an, { [an.places[0].id]: "Asha" }));
    assert.match(out, /^<\?xml version="1.0" encoding="UTF-8"/);
    assert.match(texts(out), /^Name: Asha/);
  }
});

test("a picture with a few {{placeholders}} is a template, not a scan", () => {
  const doc = (...ps: string[]) => `<w:document ${NS}><w:body>${ps.join("")}</w:body></w:document>`;
  const pic = "<w:p><w:r><w:drawing/></w:r></w:p>";
  assert.equal(contentProblem(analyzeXml(doc(pic, p(r("{{Name}}")), p(r("{{Course}}"))))), null);
  assert.equal(contentProblem(analyzeXml(doc(pic, p(r("Certificate"))))), "scan");
});

test("a cell holding a nested table is not one value; the inner table's cells are", async () => {
  const tc = (inner: string) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  const inner = `<w:tbl><w:tr>${tc(p(r("Inner A")))}${tc(p(r("x")))}</w:tr></w:tbl>`;
  const bytes = await makeDocx(`<w:tbl><w:tr>${tc(p(r("Address")))}${tc(p(r("Line one")) + inner + p(r("tail")))}</w:tr></w:tbl>` + p());
  const an = await analyse(bytes);
  assert.deepEqual(an.candidates.map((c) => [c.rule, c.path]), [["table_value", "body/tbl[0]/tr[0]/tc[1]/tbl[0]/tr[0]/tc[1]"]]);
  const xml = await part(await fill(bytes, an, { [an.places[0].id]: "Asha" }));
  assert.equal(texts(xml), "AddressLine oneInner AAshatail");
});

test("dash lines and spaced underscores are blanks; \":-\" and \" - \" still separate", async () => {
  const a = analyzeXml(`<w:document ${NS}><w:body>${p(r("Name: ----------"))}${p(r("Phone _ _ _ _ _ _"))}${p(r("Class :- 10"))}${p(r("Std - 8"))}</w:body></w:document>`);
  assert.deepEqual(a.candidates.map((c) => [c.rule, c.hint, c.text]), [
    ["leader", "Name", "----------"],
    ["leader", "Phone", "_ _ _ _ _ _"],
    ["label_colon", "Class", "10"],
    ["label_colon", "Std", "8"],
  ]);
  const bytes = await makeDocx(p(r("Name: ----------------------")));
  const an = await analyse(bytes);
  const xml = await part(await fill(bytes, an, { [an.places[0].id]: "Asha" }));
  assert.match(texts(xml), /^Name: Asha-+$/);
  assert.match(xml, /<w:u w:val="dash"\/><\/w:rPr><w:t xml:space="preserve">Asha/);
});

test("a blank line with no gap before it gets a space before the value", async () => {
  const bytes = await makeDocx(p(r("Name:__________  Class:........")) + p(r("Date of Birth"), r("          ", '<w:u w:val="single"/>')) + p(r("(______)")));
  const an = await analyse(bytes);
  const xml = await part(await fill(bytes, an, Object.fromEntries(ids(an).map((id) => [id, "Asha"]))));
  const t = texts(xml);
  assert.match(t, /^Name: Asha_*  Class: AshaDate of Birth Asha\s*\(Asha_*\)$/);
});

test("moved text (w:moveTo) is visible, moved-away text (w:moveFrom) is not", () => {
  const mv = (tag: string, t: string) => `<w:${tag} w:id="1" w:author="A" w:date="2020-01-01T00:00:00Z">${r(t)}</w:${tag}>`;
  const a = analyzeXml(`<w:document ${NS}><w:body>${p(r("Mother: "), mv("moveTo", "Sita Devi"))}${p(r("Father: "), mv("moveFrom", "Ramesh"))}</w:body></w:document>`);
  assert.deepEqual(a.candidates.map((c) => [c.hint, c.text, c.blank]), [["Mother", "Sita Devi", false], ["Father", "", true]]);
});

test("labels in any script: CJK and Arabic label cells and \"Label：\" lines have places", async () => {
  const tc = (inner: string) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  const row = (label: string) => `<w:tr>${tc(p(r(label)))}${tc("<w:p/>")}</w:tr>`;
  const tbl = `<w:tbl>${row("姓名:")}${row("电话")}${row("الاسم")}</w:tbl>`;
  const an = await analyse(await makeDocx(tbl + p(r("Имя: Иван")) + p(r("城市："))));
  assert.deepEqual(an.candidates.map((c) => [c.rule, c.hint]), [
    ["table_empty", "姓名:"],
    ["table_empty", "电话"],
    ["table_empty", "الاسم"],
    ["label_colon", "Имя"],
    ["label_colon", "城市"],
  ]);
});

test("capacity: each section's own page width and columns", async () => {
  const cols = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="720" w:bottom="1440" w:left="720" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:num="3" w:space="360"/></w:sectPr>';
  const an = await analyse(await makeDocx(p(r("Name: ")) + `<w:p><w:pPr>${cols}</w:pPr></w:p>` + p(r("Class: "))));
  const [a, b] = an.places.map((x) => x.capacity!);
  assert.ok(a < b / 2, `3-column section ${a} vs full width ${b}`);
});

/** Spreadsheet reading: the 3 sample files plus generated edge cases (no AI). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as XLSX from "xlsx";
import type { FileMeta, Spreadsheet } from "@/lib/project/types";
import { engine } from "../index";
import { SHEETS } from "./helpers/oracle";
import { fakeEncryptedOoxml } from "./helpers/files";

const meta = (name: string, b: Uint8Array): FileMeta => ({ name, size: b.length, ext: name.split(".").pop()!.toLowerCase() });
const load = (name: string) => new Uint8Array(readFileSync(join(SHEETS, name)));
const col = (s: Spreadsheet, name: string) => s.columns.find((c) => c.name === name)!.id;

function checkStudents(s: Spreadsheet, nameOf: (r: Record<string, string>) => string) {
  assert.equal(s.rows.length, 40);
  const sr = (n: number) => s.rows.find((r) => r[col(s, "Sr No")] === String(n))!;
  assert.equal(sr(1)[col(s, "DOB")], "14/03/2011", "dates as displayed (dd/mm/yyyy)");
  assert.equal(sr(1)[col(s, "Mobile")], "9822041187", "numbers as displayed");
  assert.equal(sr(13)[col(s, "DOB")], "", "missing DOB at Sr 13");
  assert.equal(sr(34)[col(s, "Exam Centre")].length, 172, "long exam centre at Sr 34");
  assert.equal(nameOf(sr(3)), "Omkar Jadhav", "trailing spaces trimmed");
  assert.ok(/[ऀ-ॿ]/.test(nameOf(sr(9))), "Devanagari name at Sr 9");
  const rolls = s.rows.map((r) => r[col(s, "Roll No")]).filter((v) => v === "1032");
  assert.equal(rolls.length, 2, "duplicate roll number 1032 kept");
}

test("class10_students.xlsx", async () => {
  const b = load("class10_students.xlsx");
  const r = await engine.readSpreadsheet(b, meta("class10_students.xlsx", b));
  assert.equal(r.kind, "ok");
  if (r.kind !== "ok") return;
  const s = r.spreadsheet;
  assert.equal(s.headerRow, 1);
  assert.equal(s.suggestedHeaderRow, 1);
  assert.equal(s.sheetName, "Class 10");
  assert.deepEqual(
    s.columns.map((c) => c.name),
    ["Sr No", "Roll No", "Student Name", "Father/Guardian Name", "Std", "Div", "DOB", "Seat No", "Exam Centre", "Hall Ticket No", "Mobile"],
  );
  assert.deepEqual(s.emptyRowNumbers, [22, 23]);
  assert.ok(s.previewRows.length >= 10);
  checkStudents(s, (r) => r[col(s, "Student Name")]);
});

test("class10_students_messy.xlsx: pick sheet, title row, header on row 3", async () => {
  const b = load("class10_students_messy.xlsx");
  const m = meta("class10_students_messy.xlsx", b);
  const r = await engine.readSpreadsheet(b, m);
  assert.equal(r.kind, "pickSheet");
  if (r.kind !== "pickSheet") return;
  assert.deepEqual(
    r.sheets.map((x) => [x.name, x.rowCount]),
    [
      ["Class 10", 40],
      ["Class 9", 12],
    ],
  );
  assert.equal(r.suggestedSheetId, r.sheets[0].id);
  const s = await engine.readSheet(b, m, r.suggestedSheetId);
  assert.equal(s.headerRow, 3);
  assert.equal(s.sheetCount, 3);
  assert.deepEqual(s.emptyRowNumbers, [24, 25]);
  assert.ok(s.columns.some((c) => c.name === "First Name") && s.columns.some((c) => c.name === "Last Name"));
  checkStudents(s, (r) => `${r[col(s, "First Name")]} ${r[col(s, "Last Name")]}`);

  // re-read with the title row as the header row
  const t = await engine.setHeaderRow(b, m, r.suggestedSheetId, 1);
  assert.equal(t.headerRow, 1);
  assert.equal(t.suggestedHeaderRow, 3);
  assert.ok(t.rows.length > 40);
});

test("class10_students.csv (UTF-8 with BOM)", async () => {
  const b = load("class10_students.csv");
  assert.deepEqual([...b.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const r = await engine.readSpreadsheet(b, meta("class10_students.csv", b));
  assert.equal(r.kind, "ok");
  if (r.kind !== "ok") return;
  const s = r.spreadsheet;
  assert.equal(s.columns[0].name, "Sr No", "BOM stripped");
  assert.deepEqual(s.emptyRowNumbers, [22, 23]);
  checkStudents(s, (r) => r[col(s, "Student Name")]);
});

test(".xls (BIFF8) is read with the pure-JS reader", async () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Roll No", "Name", "DOB"],
    [1, "Asha Rao", new Date(Date.UTC(2011, 2, 14))],
    [2, "Ravi Kumar", new Date(Date.UTC(2010, 10, 2))],
  ]);
  ws["C2"].z = "dd/mm/yyyy";
  ws["C3"].z = "dd/mm/yyyy";
  XLSX.utils.book_append_sheet(wb, ws, "Students");
  const b = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "biff8" }) as ArrayBuffer);
  const r = await engine.readSpreadsheet(b, meta("old.xls", b));
  assert.equal(r.kind, "ok");
  if (r.kind !== "ok") return;
  assert.equal(r.spreadsheet.rows.length, 2);
  assert.equal(r.spreadsheet.rows[0].B, "Asha Rao");
  assert.equal(r.spreadsheet.rows[0].C, "14/03/2011");
});

test("problems: locked, wrong type, empty, looks like a template", async () => {
  const locked = fakeEncryptedOoxml();
  assert.deepEqual(await engine.readSpreadsheet(locked, meta("secret.xlsx", locked)), { kind: "problem", problem: "locked" });

  const docx = new Uint8Array(readFileSync(join(SHEETS, "..", "templates", "ht01_underscores.docx")));
  assert.deepEqual(await engine.readSpreadsheet(docx, meta("ht01.docx", docx)), { kind: "problem", problem: "wrongType" });
  assert.deepEqual(await engine.readSpreadsheet(docx, meta("renamed.xlsx", docx)), { kind: "problem", problem: "readFailed" });

  const empty = new TextEncoder().encode("﻿\n,,,\n");
  assert.deepEqual(await engine.readSpreadsheet(empty, meta("empty.csv", empty)), { kind: "problem", problem: "empty" });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["SUNRISE PUBLIC SCHOOL"],
      ["This is to certify that the student named below is permitted to appear for the examination."],
      ["Students must bring this hall ticket and their identity card for every paper."],
      ["Mobile phones, smart watches and calculators are strictly prohibited in the hall."],
      ["Name of the Student: ______________"],
      ["Signature of the Principal"],
    ]),
    "Sheet1",
  );
  const prose = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
  assert.deepEqual(await engine.readSpreadsheet(prose, meta("hallticket.xlsx", prose)), { kind: "problem", problem: "looksLikeTemplate" });
});

test("details above the table become fixed columns", async () => {
  const build = (aoa: (string | number)[][]) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Employees");
    return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  };
  const table = [
    ["Emp ID", "Employee Name", "Designation", "Net Pay"],
    ["EMP1001", "Rahul Sharma", "Engineering Manager", 98000],
    ["EMP1002", "Priya Nair", "Senior Software Engineer", 76000],
    ["EMP1003", "Amit Kulkarni", "Software Engineer", 54000],
  ];
  const read = async (aoa: (string | number)[][]) => {
    const b = build(aoa);
    const res = await engine.readSpreadsheet(b, meta("pay.xlsx", b));
    assert.equal(res.kind, "ok");
    return (res as { spreadsheet: Spreadsheet }).spreadsheet;
  };
  const fixedOf = (s: Spreadsheet) => s.columns.filter((c) => c.fixed).map((c) => [c.id, c.name, s.rows[0][c.id]]);

  // label and value in two cells, a blank row, then the table
  let s = await read([["Pay Month", "Nov 2026"], ["Working Days", 30], [], ...table]);
  assert.equal(s.headerRow, 4);
  assert.equal(s.rows.length, 3);
  assert.deepEqual(fixedOf(s), [["B1", "Pay Month", "Nov 2026"], ["B2", "Working Days", "30"]]);
  assert.ok(s.rows.every((r) => r.B1 === "Nov 2026" && r.B2 === "30"), "same value on every record");
  assert.deepEqual(s.columns.filter((c) => !c.fixed).map((c) => c.name), ["Emp ID", "Employee Name", "Designation", "Net Pay"]);

  // no blank row; "Label: value" in one cell; two pairs on one row; a title line is not a detail
  s = await read([["ACME PRIVATE LIMITED"], ["Pay Month: Nov 2026"], ["Working Days:", 30, "Location", "Pune"], ...table]);
  assert.equal(s.headerRow, 4);
  assert.deepEqual(fixedOf(s), [["A2", "Pay Month", "Nov 2026"], ["B3", "Working Days", "30"], ["D3", "Location", "Pune"]]);

  // a group heading right above the column names is not a detail; a name already used gets a number
  s = await read([["Net Pay", "see below"], [], ["", "", "Earnings", "Deductions"], ...table]);
  assert.deepEqual(fixedOf(s), [["B1", "Net Pay (2)", "see below"]]);

  // nothing above the table: nothing added
  s = await read(table);
  assert.deepEqual(fixedOf(s), []);
});

/* ---------------------------------------------------------------- found by breaking it (Dec 2026) */

const enc = (s: string) => new TextEncoder().encode(s);
async function readText(name: string, text: string | Uint8Array) {
  const b = typeof text === "string" ? enc(text) : text;
  const r = await engine.readSpreadsheet(b, meta(name, b));
  assert.equal(r.kind, "ok", `${name} is read`);
  if (r.kind !== "ok") throw new Error("not ok");
  return r.spreadsheet;
}
const names = (s: Spreadsheet) => s.columns.map((c) => c.name);

test("delimiter: tabs win over the commas inside addresses; .tsv is always tabs", async () => {
  const text = "Name\tAddress\nRam\tFlat 2, MG Road, Shanti Nagar, Pune\nSita\tHouse 5, Camp, Near Depot, Pune\n";
  for (const file of ["list.csv", "list.tsv"]) {
    const s = await readText(file, text);
    assert.deepEqual(names(s), ["Name", "Address"]);
    assert.equal(s.rows.length, 2);
    assert.equal(s.rows[0][col(s, "Address")], "Flat 2, MG Road, Shanti Nagar, Pune");
  }
  const semi = await readText("fees.csv", "Name;Fee;Fine\nRam;1,5;2,5\nSita;3,5;4,5\n");
  assert.deepEqual(names(semi), ["Name", "Fee", "Fine"]);
  assert.equal(semi.rows[0][col(semi, "Fee")], "1,5");
});

test("header row: column names that are years or day numbers; details above a narrow table", async () => {
  const years = await readText("marks.csv", "Name,2024,2025,2026\nRam,A,B,C\nSita,B,C,A\n");
  assert.equal(years.headerRow, 1);
  assert.equal(years.rows.length, 2, "the first student is not taken for column names");
  const register = await readText("att.csv", "Attendance Nov 2026\nName,1,2,3,4,5\nRam,P,P,A,P,P\nSita,P,A,P,P,P\n");
  assert.equal(register.headerRow, 2);
  assert.deepEqual(names(register), ["Name", "1", "2", "3", "4", "5"]);
  // a list with no column names at all keeps every row (the title stays the "header")
  const bare = await readText("bare.csv", "Class list\n1,Ram,10,A\n2,Sita,10,B\n3,Gita,10,A\n");
  assert.equal(bare.rows.length, 3);
  const pay = await readText("pay.csv", "Pay Month,Nov 2026,\nName,Basic,HRA\nRam,10000,2000\nSita,12000,2400\n");
  assert.equal(pay.headerRow, 2);
  assert.deepEqual(names(pay), ["Name", "Basic", "HRA", "Pay Month"]);
  assert.equal(pay.rows[0][pay.columns[3].id], "Nov 2026");
  const two = await readText("two.csv", "School,ABC High School\nClass,10 B\nName,Roll\nRam,1\nSita,2\n");
  assert.equal(two.headerRow, 3);
  assert.equal(two.rows.length, 2);
  // column names over text-only records still read as the header
  const text = await readText("text.csv", "Name,City\nRam,Pune\nSita,Delhi\nGita,Nashik\n");
  assert.equal(text.headerRow, 1);
  assert.equal(text.rows.length, 3);
});

test("bottom rows: records with details missing and a staff list are kept; totals are not", async () => {
  const sparse = await readText("s.csv", "Roll,Name,Maths,English,Science\n1,Ram,50,60,70\n2,Sita,55,65,75\n\n3,Gita,,,\n4,Mohan,,,\n");
  assert.equal(sparse.rows.length, 4);
  assert.deepEqual(sparse.skippedRows ?? [], []);
  const staff = await readText("staff.csv", "Designation,Name,Phone,Email\nTeacher,Ram,98,a@x\nTeacher,Sita,97,b@x\nClass Teacher,Gita,96,c@x\nPrincipal,Mohan,95,d@x\n");
  assert.equal(staff.rows.length, 4);
  const note = await readText("n.csv", "Name,Roll,Class,Section\nRam,1,10,A\nNote Ram,2,10,B\n");
  assert.equal(note.rows.length, 2);
  const totals = await readText("t.csv", "Roll,Name,Maths,English\n1,Ram,50,60\n2,Sita,55,65\nTotal,,105,125\n\nClass Teacher,,,Principal\n");
  assert.equal(totals.rows.length, 2);
  assert.deepEqual((totals.skippedRows ?? []).map((r) => r.reason), ["total", "total"]);
});

test("two columns of long text are a list, not a document", async () => {
  const s = await readText("a.csv", "Name,Address\nRam Kumar,Flat 2 Shanti Nagar near bus stand Pune 411001\nSita Devi,House 5 Camp area behind the depot Pune 411002\nGita Rao,Plot 9 Sector 4 opposite the school Nashik 422001\n");
  assert.equal(s.rows.length, 3);
});

test("column names made up for repeats never clash with a written one", async () => {
  const s = await readText("d.csv", "Name,Name,Name (2),name\nA,B,C,D\nE,F,G,H\n");
  assert.equal(new Set(names(s).map((n) => n.toLowerCase())).size, 4);
  assert.equal(names(s)[0], "Name");
  assert.equal(names(s)[2], "Name (2)");
});

test("text: UTF-16 without a BOM, zero-width spaces, a very long file", async () => {
  const u16 = new Uint8Array(Buffer.from("Name,City\nRam,Pune\nSita,Delhi\n", "utf16le"));
  const s = await readText("u.csv", u16);
  assert.deepEqual(names(s), ["Name", "City"]);
  assert.equal(s.rows[0][col(s, "City")], "Pune");
  const z = await readText("z.csv", "Na​me,Roll\nRam​,01\nSita,02\n");
  assert.deepEqual(names(z), ["Name", "Roll"]);
  assert.equal(z.rows[0][col(z, "Name")], "Ram");
  const big = enc("Name,Roll\n" + Array.from({ length: 200_000 }, (_, i) => `S${i},${i}`).join("\n"));
  const r = await engine.readSpreadsheet(big, meta("big.csv", big));
  assert.deepEqual(r, { kind: "problem", problem: "tooLarge" });
});

test(".xls that is really a web page table or tab-separated text", async () => {
  const html = await readText("export.xls", "<html><body><table><tr><th>Name</th><th>Roll</th><th>City</th></tr><tr><td>Ram</td><td>01</td><td>Pune</td></tr><tr><td>Sita</td><td>02</td><td>Delhi</td></tr></table></body></html>");
  assert.deepEqual(names(html), ["Name", "Roll", "City"]);
  assert.equal(html.rows[0][col(html, "Roll")], "01", "leading zero kept");
  const tsv = await readText("export.xls", "Name\tRoll\tCity\nRam\t01\tPune\nSita\t02\tDelhi\n");
  assert.equal(tsv.rows[1][col(tsv, "Roll")], "02");
});

test("xlsx: a formula filled far down is not rows; Indian and rupee number formats are printed", async () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Roll", "Name", "Pay", "Net", "Fee"],
    [1, "Ram", 1234567.5, 1234567.5, 1234567.5],
    [2, "Sita", 50000, -2500, 99],
  ]);
  ws["C2"].z = ws["C3"].z = "#,##,##0.00";
  ws["D2"].z = ws["D3"].z = "[$₹-4009] #,##,##0.00";
  ws["E2"].z = ws["E3"].z = "₹ #,##0.00";
  for (let r = 3; r < 10_100; r++) ws[XLSX.utils.encode_cell({ r, c: 4 })] = { t: "s", v: "", f: `IF(B${r + 1}="","",C${r + 1})` };
  ws["!ref"] = "A1:E10100";
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Pay");
  const b = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  const r = await engine.readSpreadsheet(b, meta("pay.xlsx", b));
  assert.equal(r.kind, "ok");
  if (r.kind !== "ok") return;
  const s = r.spreadsheet;
  assert.equal(s.rows.length, 2);
  assert.equal(s.rows[0][col(s, "Pay")], "12,34,567.50");
  assert.equal(s.rows[0][col(s, "Net")], "₹ 12,34,567.50");
  assert.equal(s.rows[1][col(s, "Net")], "₹ -2,500.00");
  assert.equal(s.rows[0][col(s, "Fee")], "₹ 1,234,567.50");
  assert.equal(s.rows[1][col(s, "Fee")], "₹ 99.00");
});

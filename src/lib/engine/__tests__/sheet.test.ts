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

import type { Column, FileMeta, SheetInfo, Spreadsheet } from "@/lib/project/types";
import { COLUMNS, EMPTY_ROW_NUMBERS, buildStudentRows } from "./students";

export const SAMPLE_SPREADSHEET_FILE: FileMeta = {
  name: "Class10_Students.xlsx",
  size: 48 * 1024,
  ext: "xlsx",
};

const TITLE_ROW = "Sunrise Public School · Class 10 · Term 2 hall ticket list";

/** Builds the mock spreadsheet. `headerRow` changes which row holds the column names. */
export function classSpreadsheet(file: FileMeta = SAMPLE_SPREADSHEET_FILE, headerRow = 2): Spreadsheet {
  const rows = buildStudentRows();
  const header = COLUMNS.map((c) => c.name);
  const toCells = (r: Record<string, string>) => COLUMNS.map((c) => r[c.id] ?? "");
  const previewRows = [
    [TITLE_ROW, ...header.slice(1).map(() => "")],
    header,
    toCells(rows[0]),
    toCells(rows[1]),
  ];

  let columns: Column[] = COLUMNS.map((c) => ({ id: c.id, name: c.name }));
  let dataRows = rows;
  if (headerRow !== 2) {
    // Use the chosen row's cells as column names; rows above it are ignored.
    const cells = previewRows[headerRow - 1] ?? [];
    columns = COLUMNS.map((c, i) => ({ id: c.id, name: cells[i]?.trim() || `Column ${i + 1}` }));
    dataRows = headerRow === 1 ? rows : rows.slice(headerRow - 2);
  }

  return {
    file,
    sheetName: "Sheet 1",
    sheetCount: 1,
    headerRow,
    suggestedHeaderRow: 2,
    previewRows,
    columns,
    rows: dataRows,
    emptyRowNumbers: EMPTY_ROW_NUMBERS,
  };
}

export const MOCK_SHEETS: SheetInfo[] = [
  { id: "s1", name: "Sheet 1", rowCount: 42 },
  { id: "s2", name: "Class 9 (last year)", rowCount: 38 },
  { id: "s3", name: "Notes", rowCount: 0 },
];

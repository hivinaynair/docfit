/** Spreadsheet + oracle template -> FilledDocument list (what the platform would build). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FilledDocument, Match, Spreadsheet } from "@/lib/project/types";
import { valuesForRow } from "../../fill/values";
import { readSpreadsheet } from "../../sheet/read";
import { SHEETS, oracleMatches, type OracleTemplate } from "./oracle";

export async function classList(): Promise<Spreadsheet> {
  const b = new Uint8Array(readFileSync(join(SHEETS, "class10_students.xlsx")));
  const r = await readSpreadsheet(b, { name: "class10_students.xlsx", size: b.length, ext: "xlsx" });
  if (r.kind !== "ok") throw new Error("class list not readable");
  return r.spreadsheet;
}

export function documentsFor(t: OracleTemplate, sheet: Spreadsheet): { matches: Match[]; documents: FilledDocument[] } {
  const matches = oracleMatches(t, sheet);
  const documents = sheet.rows.map((row, i) => ({ id: `doc-${i + 1}`, rowIndex: i, values: valuesForRow(row, matches, sheet), pageCount: 1, styles: {} }));
  return { matches, documents };
}

/** Document of the student with this Sr No. */
export function bySr(sheet: Spreadsheet, docs: FilledDocument[], sr: number): FilledDocument {
  const col = sheet.columns.find((c) => c.name === "Sr No")!.id;
  const i = sheet.rows.findIndex((r) => r[col] === String(sr));
  return docs[i];
}

/** Small xlsx reader: headers + rows as displayed text (first worksheet, first non-empty row = headers). */
import ExcelJS from "exceljs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDate(d: Date, numFmt: string | undefined): string {
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = String(d.getUTCFullYear());
  const f = (numFmt ?? "").toLowerCase();
  if (/mmm/.test(f)) return `${dd}-${MONTHS[d.getUTCMonth()]}-${yyyy}`;
  if (/^m+[\/-]d+/.test(f)) return `${mm}/${dd}/${yyyy}`;
  if (/^y+[\/-]m+/.test(f)) return `${yyyy}-${mm}-${dd}`;
  const sep = f.includes("-") ? "-" : f.includes(".") ? "." : "/";
  return `${dd}${sep}${mm}${sep}${yyyy}`; // Indian default dd/mm/yyyy
}

function cellDisplay(cell: ExcelJS.Cell): string {
  let v: any = cell.value;
  if (v && typeof v === "object" && "result" in v) v = v.result; // formula
  if (v && typeof v === "object" && "richText" in v) return v.richText.map((r: any) => r.text).join("");
  if (v && typeof v === "object" && "text" in v) return String(v.text); // hyperlink
  if (v instanceof Date) return fmtDate(v, cell.numFmt);
  if (v === null || v === undefined) return "";
  if (typeof v === "number" && cell.numFmt && /0\.0+/.test(cell.numFmt)) {
    const dp = (cell.numFmt.match(/0\.(0+)/)?.[1].length ?? 0);
    return v.toFixed(dp);
  }
  return String(v);
}

export async function readSheet(path: string): Promise<{ headers: string[]; rows: string[][] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.worksheets[0];
  const all: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals: string[] = [];
    for (let c = 1; c <= ws.columnCount; c++) vals.push(cellDisplay(row.getCell(c)).trim());
    if (vals.some((v) => v !== "")) all.push(vals);
  });
  const [headers = [], ...rows] = all;
  return { headers, rows };
}

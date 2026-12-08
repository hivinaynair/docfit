import type { Match, Spreadsheet } from "@/lib/project/types";

/** Values for each matched place for one spreadsheet row. */
export function valuesForRow(row: Record<string, string>, matches: Match[], spreadsheet: Spreadsheet): Record<string, string> {
  const known = new Set(spreadsheet.columns.map((c) => c.id));
  const cell = (id: string) => (known.has(id) ? (row[id] ?? "").trim() : "");
  const out: Record<string, string> = {};
  for (const m of matches) {
    const s = m.source;
    switch (s.kind) {
      case "column":
        out[m.placeId] = cell(s.columnId);
        break;
      case "join":
        out[m.placeId] = s.columnIds
          .map(cell)
          .filter((v) => v !== "")
          .join(s.separator === "comma" ? ", " : s.separator === "none" ? "" : " ");
        break;
      case "text":
        out[m.placeId] = s.text;
        break;
      default:
        out[m.placeId] = "";
    }
  }
  return out;
}

/**
 * Stand-in engine so the platform can be tested end to end before the real
 * engine (feat/engine) lands. It is deliberately simple:
 *
 * - spreadsheets: .xlsx via exceljs (displayed text), .csv by hand; .xls is not read
 * - templates: explicit placeholders ({{Name}}, [Name], <<Name>>, «Name») are the places
 * - matching: column-name similarity
 * - filling: placeholder text replaced in the Word XML (styles are not applied)
 * - chat: always asks a clarifying question
 *
 * Swap it for the real engine in `src/lib/server/engine.ts`.
 */
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { ChatResult, DocfitEngine, EditOp, TemplateAnalysis } from "@/lib/engine/contract";
import { resolveValue } from "@/lib/project/derive";
import type {
  Column,
  FileMeta,
  FilledDocument,
  Issue,
  Match,
  Place,
  SheetInfo,
  Spreadsheet,
  SpreadsheetReadResult,

} from "@/lib/project/types";

/* ------------------------------------------------------------------ */
/* Spreadsheets                                                        */
/* ------------------------------------------------------------------ */

type Grid = string[][];

function parseCsv(text: string): Grid {
  const rows: Grid = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim()));
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v instanceof Date) return `${pad2(v.getUTCDate())}/${pad2(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  try {
    return (cell.text ?? "").trim();
  } catch {
    return String(v ?? "").trim();
  }
}

async function loadSheets(bytes: Uint8Array, file: FileMeta): Promise<{ name: string; grid: Grid }[] | "locked" | "readFailed"> {
  if (file.ext === "csv") return [{ name: file.name.replace(/\.[^.]+$/, ""), grid: parseCsv(new TextDecoder().decode(bytes)) }];
  // Password-protected Office files are OLE containers, not zips.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return file.ext === "xlsx" ? "locked" : "readFailed";
  if (file.ext !== "xlsx") return "readFailed";
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return wb.worksheets.map((ws) => {
      const grid: Grid = [];
      for (let r = 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const cells: string[] = [];
        for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(row.getCell(c)));
        grid.push(cells);
      }
      return { name: ws.name, grid };
    });
  } catch {
    return "readFailed";
  }
}

const nonEmpty = (r: string[]) => r.filter((c) => c.trim()).length;

function slug(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "col"
  );
}

function buildSpreadsheet(grid: Grid, file: FileMeta, sheetName: string, sheetCount: number, headerRow?: number): Spreadsheet {
  const suggested = Math.max(1, grid.findIndex((r) => nonEmpty(r) >= 2) + 1);
  const header = headerRow ?? suggested;
  const head = grid[header - 1] ?? [];
  const columns: (Column & { index: number })[] = [];
  const used = new Set<string>();
  head.forEach((name, index) => {
    if (!name.trim()) return;
    let id = slug(name);
    for (let n = 2; used.has(id); n++) id = `${slug(name)}_${n}`;
    used.add(id);
    columns.push({ id, name: name.trim(), index });
  });
  const rows: Record<string, string>[] = [];
  const emptyRowNumbers: number[] = [];
  for (let r = header; r < grid.length; r++) {
    const cells = grid[r];
    if (!nonEmpty(cells)) {
      emptyRowNumbers.push(r + 1);
      continue;
    }
    const row: Record<string, string> = {};
    for (const c of columns) row[c.id] = cells[c.index] ?? "";
    rows.push(row);
  }
  // Trailing empty rows are just the end of the sheet.
  while (emptyRowNumbers.length && emptyRowNumbers[emptyRowNumbers.length - 1] > header + rows.length) emptyRowNumbers.pop();
  return {
    file,
    sheetName,
    sheetCount,
    headerRow: header,
    suggestedHeaderRow: suggested,
    previewRows: grid.slice(0, 8).map((r) => r.slice(0, 12)),
    columns: columns.map(({ id, name }) => ({ id, name })),
    rows,
    emptyRowNumbers,
  };
}

async function sheetsWithData(bytes: Uint8Array, file: FileMeta) {
  const sheets = await loadSheets(bytes, file);
  if (typeof sheets === "string") return sheets;
  return sheets.map((s, i) => ({ ...s, id: String(i) })).filter((s) => s.grid.some((r) => nonEmpty(r) > 0));
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

const XML_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;
const PLACEHOLDER = /\{\{([^{}<>]{1,60})\}\}|\[([^\[\]<>]{1,60})\]|&lt;&lt;(.{1,60}?)&gt;&gt;|«([^«»<>]{1,60})»/g;
/** Placeholder-looking slots that are not filled from the spreadsheet. */
const LEAVE = /photo|signature|sign\b|seal|stamp/i;

interface StubAnalysis extends TemplateAnalysis {
  version: 1;
  stub: true;
  /** place id → the exact XML text of each placeholder for it. */
  tokens: Record<string, string[]>;
}

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const xmlUnescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

async function xmlParts(zip: JSZip) {
  const names = Object.keys(zip.files).filter((n) => XML_PARTS.test(n));
  return Promise.all(names.map(async (name) => ({ name, xml: await zip.file(name)!.async("string") })));
}

function pageSizeOf(xml: string) {
  const m = xml.match(/<w:pgSz[^>]*w:w="(\d+)"[^>]*w:h="(\d+)"/);
  if (!m) return "A4";
  const w = Number(m[1]);
  if (Math.abs(w - 11906) < 50) return "A4";
  if (Math.abs(w - 12240) < 50) return "Letter";
  return `${Math.round((w / 1440) * 25.4)}×${Math.round((Number(m[2]) / 1440) * 25.4)} mm`;
}

/* ------------------------------------------------------------------ */
/* Matching                                                            */
/* ------------------------------------------------------------------ */

const SYNONYMS: Record<string, string> = { dob: "date birth", std: "standard class", div: "division", no: "number", candidate: "student" };

function words(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .flatMap((w) => [w, ...(SYNONYMS[w]?.split(" ") ?? [])])
    .filter((w) => !["of", "the", "name"].includes(w) || s.trim().split(/\s+/).length === 1);
}

function similarity(a: string, b: string) {
  const na = a.toLowerCase().replace(/[^a-z0-9]/g, "");
  const nb = b.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (na && na === nb) return 1;
  const wa = new Set(words(a));
  const wb = new Set(words(b));
  if (!wa.size || !wb.size) return 0;
  let both = 0;
  for (const w of wa) if (wb.has(w)) both++;
  return both / Math.min(wa.size, wb.size) - (Math.max(wa.size, wb.size) - both) * 0.05;
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export const stubEngine: DocfitEngine = {
  async readSpreadsheet(bytes, file): Promise<SpreadsheetReadResult> {
    const sheets = await sheetsWithData(bytes, file);
    if (sheets === "locked" || sheets === "readFailed") return { kind: "problem", problem: sheets };
    if (!sheets.length) return { kind: "problem", problem: "empty" };
    if (sheets.length > 1) {
      const infos: SheetInfo[] = sheets.map((s) => ({ id: s.id, name: s.name, rowCount: Math.max(0, s.grid.filter((r) => nonEmpty(r)).length - 1) }));
      const biggest = [...infos].sort((a, b) => b.rowCount - a.rowCount)[0];
      return { kind: "pickSheet", sheets: infos, suggestedSheetId: biggest.id };
    }
    const sheet = buildSpreadsheet(sheets[0].grid, file, sheets[0].name, 1);
    if (!sheet.rows.length || !sheet.columns.length) return { kind: "problem", problem: "empty" };
    return { kind: "ok", spreadsheet: sheet };
  },

  async readSheet(bytes, file, sheetId) {
    const sheets = await sheetsWithData(bytes, file);
    if (typeof sheets === "string") throw new Error(sheets);
    const s = sheets.find((x) => x.id === sheetId) ?? sheets[0];
    return buildSpreadsheet(s.grid, file, s.name, sheets.length);
  },

  async setHeaderRow(bytes, file, sheetId, row) {
    const sheets = await sheetsWithData(bytes, file);
    if (typeof sheets === "string") throw new Error(sheets);
    const s = sheets.find((x) => x.id === sheetId) ?? sheets[0];
    return buildSpreadsheet(s.grid, file, s.name, sheets.length, row);
  },

  async readTemplate(bytes, file, render) {
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return { value: { result: { kind: "problem", problem: "locked" } }, usage: [] };
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch {
      return { value: { result: { kind: "problem", problem: "readFailed" } }, usage: [] };
    }
    if (!zip.file("word/document.xml")) {
      const looksLikeSheet = !!zip.file("xl/workbook.xml");
      return { value: { result: { kind: "problem", problem: looksLikeSheet ? "looksLikeSpreadsheet" : "readFailed" } }, usage: [] };
    }
    const parts = await xmlParts(zip);
    const places: Place[] = [];
    const tokens: Record<string, string[]> = {};
    for (const { xml } of parts) {
      for (const m of xml.matchAll(PLACEHOLDER)) {
        const inner = xmlUnescape((m[1] ?? m[2] ?? m[3] ?? m[4]).trim());
        if (!inner || LEAVE.test(inner)) continue;
        const id = slug(inner);
        if (!tokens[id]) {
          tokens[id] = [];
          places.push({ id, label: inner });
        }
        if (!tokens[id].includes(m[0])) tokens[id].push(m[0]);
      }
    }
    const { pageCount } = await render(bytes);
    const doc = parts.find((p) => p.name === "word/document.xml")!.xml;
    const analysis: StubAnalysis = { version: 1, stub: true, tokens };
    return {
      value: { result: { kind: "ok", template: { file, pageCount, pageSize: pageSizeOf(doc), places } }, analysis },
      usage: [],
    };
  },

  async matchFields(template, _analysis, spreadsheet) {
    const taken = new Set<string>();
    const matches: Match[] = template.places.map((p) => {
      let best: { id: string; score: number } | null = null;
      for (const c of spreadsheet.columns) {
        const score = similarity(p.label, c.name);
        if (!best || score > best.score) best = { id: c.id, score };
      }
      if (best && best.score >= 0.5 && !taken.has(best.id)) {
        taken.add(best.id);
        return { placeId: p.id, source: { kind: "column", columnId: best.id }, unsure: best.score < 0.75 };
      }
      return { placeId: p.id, source: { kind: "none" }, unsure: false };
    });
    return { value: matches, usage: [] };
  },

  valuesForRow(row, matches) {
    const values: Record<string, string> = {};
    for (const m of matches) values[m.placeId] = resolveValue(m.source, row);
    return values;
  },

  async fillDocument({ templateDocx, analysis, values }) {
    const tokens = (analysis as StubAnalysis).tokens ?? {};
    const zip = await JSZip.loadAsync(templateDocx);
    for (const { name, xml } of await xmlParts(zip)) {
      let out = xml;
      for (const [placeId, list] of Object.entries(tokens)) {
        const v = xmlEscape(values[placeId] ?? "");
        for (const t of list) out = out.split(t).join(v);
      }
      if (out !== xml) zip.file(name, out);
    }
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  },

  async combineDocx(docs) {
    if (!docs.length) throw new Error("No documents");
    const first = await JSZip.loadAsync(docs[0]);
    const firstXml = await first.file("word/document.xml")!.async("string");
    const bodyOf = (xml: string) => {
      const m = xml.match(/<w:body>([\s\S]*)<\/w:body>/);
      return m ? m[1] : "";
    };
    const sect = (body: string) => body.match(/<w:sectPr[\s\S]*<\/w:sectPr>\s*$/)?.[0] ?? "";
    const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    const bodies: string[] = [];
    let lastSect = "";
    for (const d of docs) {
      const zip = d === docs[0] ? first : await JSZip.loadAsync(d);
      const body = bodyOf(d === docs[0] ? firstXml : await zip.file("word/document.xml")!.async("string"));
      lastSect = sect(body);
      bodies.push(lastSect ? body.slice(0, body.length - lastSect.length) : body);
    }
    const combined = firstXml.replace(/<w:body>[\s\S]*<\/w:body>/, () => `<w:body>${bodies.join(pageBreak)}${lastSect}</w:body>`);
    first.file("word/document.xml", combined);
    return first.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  },

  findIssues({ template, matches, documents, pageCounts }) {
    const issues: Issue[] = [];
    const counts = new Map<string, number>();
    const rollPlaces = template.places.filter((p) => /roll/i.test(p.id) || /roll/i.test(p.label)).map((p) => p.id);
    for (const d of documents)
      for (const pid of rollPlaces) {
        const v = d.values[pid]?.trim();
        if (v) counts.set(`${pid}\u0000${v}`, (counts.get(`${pid}\u0000${v}`) ?? 0) + 1);
      }
    documents.forEach((d: FilledDocument, i) => {
      for (const p of template.places) {
        const m = matches.find((x) => x.placeId === p.id);
        if (!m || m.source.kind === "none") continue;
        const v = d.values[p.id] ?? "";
        if (!v.trim()) issues.push({ id: `missing-${d.id}-${p.id}`, type: "missing", documentId: d.id, placeId: p.id });
        else if (p.capacity && v.length > p.capacity && !d.styles[p.id]?.fit)
          issues.push({ id: `overflow-${d.id}-${p.id}`, type: "overflow", documentId: d.id, placeId: p.id });
        if (rollPlaces.includes(p.id) && v.trim() && (counts.get(`${p.id}\u0000${v.trim()}`) ?? 0) > 1)
          issues.push({ id: `duplicate-${d.id}-${p.id}`, type: "duplicate", documentId: d.id, placeId: p.id });
      }
      if ((pageCounts[i] ?? 1) > template.pageCount) {
        const longest = Object.entries(d.values).sort((a, b) => b[1].length - a[1].length)[0];
        if (longest) issues.push({ id: `extraPage-${d.id}-${longest[0]}`, type: "extraPage", documentId: d.id, placeId: longest[0] });
      }
    });
    return issues;
  },

  async fixIssues(issues) {
    const ops: EditOp[] = issues
      .filter((i) => i.type === "overflow" || i.type === "extraPage")
      .map((i) => ({ op: "fit_text", placeIds: [i.placeId], documentIds: [i.documentId] }));
    return { value: ops, usage: [] };
  },

  async chat(instruction, context): Promise<{ value: ChatResult; usage: [] }> {
    const labels = context.template.places.slice(0, 3).map((p) => p.label);
    return {
      value: {
        reply: {
          kind: "clarify",
          text: "Ask AI isn't connected in this build yet. Which part of the page should I change?",
          options: labels,
        },
        ops: [],
      },
      usage: [],
    };
  },
};


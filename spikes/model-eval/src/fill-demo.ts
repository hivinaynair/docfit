/**
 * Fill demo (no AI): fills 3 spreadsheet rows into each template using the truth columns,
 * converts to PDF with LibreOffice and flags documents that run onto an extra page.
 *
 *   npx tsx src/fill-demo.ts [all|fixtures|ht01,ht02…]   -> out/*.docx, out/*.pdf
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, copyFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { execFileSync } from "node:child_process";
import { PDFDocument } from "pdf-lib";
import { analyze } from "./detect.ts";
import { fillTemplate } from "./fill.ts";
import { ROOT } from "./llm.ts";
import { loadTruth, align, norm } from "./score.ts";
import { readSheet } from "./sheet.ts";

const SAMPLES = join(ROOT, "..", "..", "samples");
const FIXTURES = join(ROOT, "fixtures");
const OUT = join(ROOT, "out");
mkdirSync(OUT, { recursive: true });

const sel = process.argv[2] ?? "all";
const truthFiles = (d: string) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".truth.json")).sort().map((f) => join(d, f)) : []);
const sampleT = truthFiles(join(SAMPLES, "templates"));
const fixT = truthFiles(FIXTURES);
const picked =
  sel === "all" ? (sampleT.length ? sampleT : fixT) : sel === "fixtures" ? fixT : sel.split(",").map((n) => [...sampleT, ...fixT].find((p) => basename(p).startsWith(n))!).filter(Boolean);

function rowValue(headers: string[], row: string[], col: string | string[]): string {
  const get = (h: string) => row[headers.findIndex((x) => x.trim().toLowerCase() === h.trim().toLowerCase())] ?? "";
  if (Array.isArray(col)) return col.map(get).join(" - ");
  if (col.startsWith("CONSTANT:")) return col.slice(9);
  return get(col);
}

const toPdf: string[] = [];
const jobs: { tpl: string; file: string; missing: string[] }[] = [];
for (const tp of picked) {
  const truth = loadTruth(tp);
  const docxPath = existsSync(join(dirname(tp), truth.template)) ? join(dirname(tp), truth.template) : join(SAMPLES, "templates", truth.template);
  const buf = readFileSync(docxPath);
  const a = await analyze(buf);
  const al = align(truth, a.plain, a.internals);
  const sheetPath = tp.startsWith(FIXTURES) ? join(FIXTURES, "students.xlsx") : join(SAMPLES, "spreadsheets", "class10_students.xlsx");
  const { headers, rows } = await readSheet(sheetPath);
  const nameCol = truth.places.find((p) => p.id === "student_name")?.column;
  const nameIdx = typeof nameCol === "string" ? headers.indexOf(nameCol) : -1;
  const longest = nameIdx >= 0 ? rows.reduce((b, r, i) => (r[nameIdx].length > rows[b][nameIdx].length ? i : b), 0) : 2;
  const rowIdx = [...new Set([0, 1, longest])];
  const name = basename(tp).replace(/\.truth\.json$/, "");
  copyFileSync(docxPath, join(OUT, `${name}__template.docx`));
  toPdf.push(join(OUT, `${name}__template.docx`));
  for (const ri of rowIdx) {
    const values: Record<string, string> = {};
    const places: { id: string; action: "fill" | "leave" }[] = [];
    truth.places.forEach((p, i) => {
      const cid = al[i].candId;
      if (!cid || p.action !== "fill" || !p.column) return;
      values[cid] = rowValue(headers, rows[ri], p.column);
      places.push({ id: cid, action: "fill" });
    });
    const out = await fillTemplate(buf, places, values);
    const file = join(OUT, `${name}__row${ri + 1}.docx`);
    writeFileSync(file, out);
    // verify every value landed in the document text
    const check = await analyze(out);
    const text = norm(check.plain);
    const missing = Object.values(values).filter((v) => v && !text.includes(norm(v)));
    jobs.push({ tpl: name, file, missing });
    toPdf.push(file);
  }
}

console.log(`converting ${toPdf.length} documents with LibreOffice…`);
try {
  execFileSync("soffice", ["--headless", "--convert-to", "pdf", "--outdir", OUT, ...toPdf], { stdio: "pipe", timeout: 600_000 });
} catch (e: any) {
  console.error("soffice failed:", String(e.stderr ?? e.message).slice(0, 500));
}
const pages = async (docx: string) => {
  const pdf = docx.replace(/\.docx$/, ".pdf");
  if (!existsSync(pdf)) return NaN;
  return (await PDFDocument.load(readFileSync(pdf))).getPageCount();
};

console.log("\n| document | pages | template pages | extra page? | values missing from text |\n|---|---:|---:|---|---|");
for (const j of jobs) {
  const p = await pages(j.file);
  const tp = await pages(join(OUT, `${j.tpl}__template.docx`));
  console.log(`| ${basename(j.file)} | ${p} | ${tp} | ${p > tp ? "**YES**" : "no"} | ${j.missing.join(", ") || "–"} |`);
}
console.log(`\nPDFs in ${OUT}`);

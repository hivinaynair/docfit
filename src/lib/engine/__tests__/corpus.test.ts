/** Every file in samples/hunt is read again and compared with what it gave last time
 *  (samples/hunt/expected.json). No AI. A difference is not always a bug: when the change is meant,
 *  run `UPDATE_CORPUS=1 npm run test:engine` and read the diff of expected.json before committing. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { FileMeta } from "@/lib/project/types";
import { engine } from "../index";
import { SheetProblemError } from "../sheet/read";
import { analyzePackage, openDocx } from "../template/docx";
import { contentProblem } from "../template/read";
import { ROOT } from "./helpers/oracle";

const DIR = join(ROOT, "samples", "hunt");
const FILE = join(DIR, "expected.json");
const UPDATE = process.env.UPDATE_CORPUS === "1";

type Seen = Record<string, unknown>;
const expected: { spreadsheets: Seen; word: Seen } = JSON.parse(readFileSync(FILE, "utf8"));
const seen: { spreadsheets: Seen; word: Seen } = { spreadsheets: {}, word: {} };

const files = (kind: string) => readdirSync(join(DIR, kind)).filter((f) => !f.startsWith(".")).sort();
const bytes = (kind: string, name: string) => new Uint8Array(readFileSync(join(DIR, kind, name)));
const meta = (name: string, b: Uint8Array): FileMeta => ({ name, size: b.length, ext: name.split(".").pop()!.toLowerCase() });
const short = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n)}… (${s.length})` : s);
const some = (list: string[], n: number) => (list.length > n ? [...list.slice(0, n).map((s) => short(s)), `… (${list.length})`] : list.map((s) => short(s)));

async function sheet(name: string): Promise<unknown> {
  const b = bytes("spreadsheets", name);
  try {
    const r = await engine.readSpreadsheet(b, meta(name, b));
    if (r.kind === "problem") return `problem: ${r.problem}`;
    if (r.kind === "pickSheet") return { pick: r.sheets.map((s) => s.name), suggested: r.sheets.find((s) => s.id === r.suggestedSheetId)?.name };
    const s = r.spreadsheet;
    const row = (i: number) => (s.rows[i] ? some(s.columns.map((c) => s.rows[i][c.id] ?? ""), 12) : []);
    return {
      sheet: s.sheetName,
      headerRow: s.headerRow,
      columns: some(s.columns.map((c) => c.name), 12),
      rows: s.rows.length,
      first: row(0),
      last: row(s.rows.length - 1),
      skipped: (s.skippedRows ?? []).map((x) => `${x.row} ${x.reason}`),
    };
  } catch (e) {
    if (e instanceof SheetProblemError) return `problem: ${e.problem}`;
    throw e;
  }
}

async function word(name: string): Promise<unknown> {
  const b = bytes("word", name);
  const o = await openDocx(b, meta(name, b).ext);
  if (!o.ok) return `problem: ${o.problem}`;
  let a;
  try {
    a = analyzePackage(o.pkg);
  } catch {
    return "problem: readFailed";
  }
  const cp = contentProblem(a.main);
  if (cp) return `problem: ${cp}`;
  return {
    candidates: a.candidates.length,
    places: some(a.candidates.map((c) => `${c.rule} | ${c.hint ?? ""} | ${c.text}`), 40),
  };
}

for (const [kind, read] of [
  ["spreadsheets", sheet],
  ["word", word],
] as const)
  for (const name of files(kind))
    test(`${kind}/${name}`, async () => {
      const got = JSON.parse(JSON.stringify(await read(name)));
      seen[kind][name] = got;
      if (UPDATE) return;
      assert.ok(name in expected[kind], "new file: run UPDATE_CORPUS=1 npm run test:engine and commit expected.json");
      assert.deepEqual(got, expected[kind][name]);
    });

test("no saved result is left without its file", () => {
  if (UPDATE) return;
  for (const kind of ["spreadsheets", "word"] as const) assert.deepEqual(Object.keys(expected[kind]).filter((n) => !files(kind).includes(n)), []);
});

after(() => {
  if (UPDATE) writeFileSync(FILE, `${JSON.stringify(seen, null, 2)}\n`);
});

/**
 * End-to-end with real AI calls (Vercel AI Gateway): readTemplate + matchFields on 3 templates.
 * Run with `npm run test:engine:ai` (needs AI_GATEWAY_API_KEY; costs about a cent).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import JSZip from "jszip";
import type { Spreadsheet } from "@/lib/project/types";
import type { AiUsage } from "../../contract";
import { engine } from "../../index";
import { asEngineAnalysis } from "../../template/analysis";
import { analyzeXml } from "../../template/detect";
import { SHEETS, TEMPLATES } from "../helpers/oracle";
import { sofficeRender } from "../helpers/render";
import { align, loadTruth } from "../helpers/truth";

const usage: AiUsage[] = [];
after(() => {
  const cost = usage.reduce((s, u) => s + (u.costUsd ?? 0), 0);
  const tin = usage.reduce((s, u) => s + u.inputTokens, 0);
  const tout = usage.reduce((s, u) => s + u.outputTokens, 0);
  console.log(`AI calls: ${usage.length}, fallback used: ${usage.filter((u) => u.usedFallback).length}, tokens in/out: ${tin}/${tout}, cost $${cost.toFixed(5)}`);
});

async function sheet(name: string): Promise<Spreadsheet> {
  const b = new Uint8Array(readFileSync(join(SHEETS, name)));
  const meta = { name, size: b.length, ext: name.split(".").pop()! };
  const r = await engine.readSpreadsheet(b, meta);
  if (r.kind === "ok") return r.spreadsheet;
  if (r.kind === "pickSheet") return engine.readSheet(b, meta, r.suggestedSheetId);
  throw new Error(`unexpected ${r.kind}`);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const CASES = [
  ["ht01_underscores", "class10_students.xlsx"],
  ["ht07_mixed_marathi", "class10_students.xlsx"],
  ["ht08_tricky", "class10_students_messy.xlsx"],
] as const;

for (const [name, sheetName] of CASES) {
  test(`readTemplate + matchFields: ${name} x ${sheetName}`, { timeout: 300_000 }, async () => {
    const bytes = new Uint8Array(readFileSync(join(TEMPLATES, `${name}.docx`)));
    const truth = loadTruth(join(TEMPLATES, `${name}.truth.json`));
    const r = await engine.readTemplate(bytes, { name: `${name}.docx`, size: bytes.length, ext: "docx" }, sofficeRender);
    usage.push(...r.usage);
    assert.ok(r.usage.length >= 1 && r.usage[0].inputTokens > 0);
    const res = r.value.result;
    assert.equal(res.kind, "ok");
    if (res.kind !== "ok") return;
    assert.equal(res.template.pageCount, 1);
    assert.equal(res.template.pageSize, "A4");
    const a = asEngineAnalysis(r.value.analysis!);

    // fill/leave decision on every truth place
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    const det = analyzeXml(xml);
    const al = align(truth, det.plain, det.internals);
    let ok = 0;
    truth.places.forEach((tp, i) => {
      const c = a.candidates.find((x) => x.id === al[i].candId);
      if (c && c.action === tp.action) ok++;
      else console.log(`  ${name}: ${tp.id} expected ${tp.action}, got ${c?.action} (${c?.label})`);
    });
    console.log(`${name}: labelling ${ok}/${truth.places.length} correct, ${res.template.places.length} places`);
    assert.ok(ok / truth.places.length >= 0.9);

    // matching
    const s = await sheet(sheetName);
    const m = await engine.matchFields(res.template, a, s);
    usage.push(...m.usage);
    assert.equal(m.value.length, res.template.places.length);
    const colName = (id: string) => s.columns.find((c) => c.id === id)?.name ?? "";
    let mOk = 0;
    let mTotal = 0;
    truth.places.forEach((tp, i) => {
      if (tp.action !== "fill" || typeof tp.column !== "string") return;
      const placeId = a.candidates.find((x) => x.id === al[i].candId)?.placeId;
      const got = m.value.find((x) => x.placeId === placeId)?.source;
      const want = tp.column;
      mTotal++;
      let good = false;
      // a constant the template does not print ("Date of issue: ____") is left for the teacher to type
      if (want.startsWith("CONSTANT:")) good = got?.kind === "text" && (norm(got.text) === norm(want.slice(9)) || got.text === "");
      else if (got?.kind === "column") good = norm(colName(got.columnId)) === norm(want);
      else if (got?.kind === "join") good = want === "Student Name" && norm(got.columnIds.map(colName).join("")) === norm("First NameLast Name");
      if (good) mOk++;
      else console.log(`  ${name}: match ${tp.id} expected ${want}, got ${JSON.stringify(got)}`);
    });
    console.log(`${name}: matching ${mOk}/${mTotal} correct`);
    assert.ok(mOk / mTotal >= 0.9);
  });
}

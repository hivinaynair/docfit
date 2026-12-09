/** findIssues and fixIssues (stubbed AI for shortening). */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { DEFAULT_FALLBACK_MODEL } from "../ai/call";
import { engine } from "../index";
import { asEngineAnalysis } from "../template/analysis";
import { findIssues } from "../review/issues";
import { bySr, classList, documentsFor } from "./helpers/docs";
import { oracleTemplate } from "./helpers/oracle";
import { restoreAi, stubAi } from "./helpers/stub-ai";

afterEach(restoreAi);

async function setup(name = "ht01_underscores") {
  const t = await oracleTemplate(name);
  const sheet = await classList();
  const { matches, documents } = documentsFor(t, sheet);
  const place = (truthId: string) => t.placeOf.get(truthId)!;
  return { t, sheet, matches, documents, place };
}

test("overflow, missing, duplicate and extraPage are found", async () => {
  const { t, sheet, matches, documents, place } = await setup();
  const pageCounts = documents.map(() => 1);
  const sr5 = bySr(sheet, documents, 5);
  pageCounts[documents.indexOf(sr5)] = 2;
  const input = { template: t.template, analysis: asEngineAnalysis(t.analysis), spreadsheet: sheet, matches, documents, pageCounts };
  assert.equal(engine.findIssues(input).filter((i) => i.type === "duplicate").length, 0, "duplicates are off for now");
  const issues = findIssues(input, { duplicates: true });
  const has = (type: string, sr: number, truthId: string) => issues.some((i) => i.type === type && i.documentId === bySr(sheet, documents, sr).id && i.placeId === place(truthId));

  assert.ok(has("overflow", 34, "exam_centre"), "Sr 34 long exam centre overflows");
  assert.ok(has("missing", 13, "dob"), "Sr 13 has no DOB");
  assert.ok(has("duplicate", 32, "roll_no") && has("duplicate", 33, "roll_no"), "roll no 1032 twice");
  assert.equal(issues.filter((i) => i.type === "duplicate").length, 2);
  const extra = issues.filter((i) => i.type === "extraPage");
  assert.equal(extra.length, 1);
  assert.equal(extra[0].documentId, sr5.id);
  assert.equal(new Set(issues.map((i) => i.id)).size, issues.length, "issue ids are unique");
  assert.equal(issues.filter((i) => i.type === "missing").length, 1);
});

test("fit removes an overflow that fits at the smallest size", async () => {
  const { t, sheet, matches, documents, place } = await setup("ht06_placeholders");
  const issues = engine.findIssues({ template: t.template, analysis: t.analysis, spreadsheet: sheet, matches, documents, pageCounts: documents.map(() => 1) });
  const name = issues.find((i) => i.type === "overflow" && i.placeId === place("student_name"));
  assert.ok(name, "the long name overflows its place in the sentence");
  const fixed = await engine.fixIssues([name], documents, t.analysis);
  assert.deepEqual(fixed.value, [{ op: "fit_text", placeIds: [name.placeId], documentIds: [name.documentId] }]);
  assert.deepEqual(fixed.usage, [], "no AI needed");
  const styled = documents.map((d) => (d.id === name.documentId ? { ...d, styles: { [name.placeId]: { fit: true } } } : d));
  const after = engine.findIssues({ template: t.template, analysis: t.analysis, spreadsheet: sheet, matches, documents: styled, pageCounts: documents.map(() => 1) });
  assert.ok(!after.some((i) => i.id === name.id), "fit fixes it");
});

test("fixIssues: overflow too long even when shrunk is shortened by AI; missing/duplicate give no ops", async () => {
  const { t, sheet, matches, documents, place } = await setup();
  const issues = engine.findIssues({ template: t.template, analysis: t.analysis, spreadsheet: sheet, matches, documents, pageCounts: documents.map(() => 1) });
  const sr34 = bySr(sheet, documents, 34);
  const centre = issues.find((i) => i.type === "overflow" && i.documentId === sr34.id)!;
  const calls = stubAi((c, n) => {
    const items = JSON.parse(c.prompt.slice(c.prompt.indexOf("["))) as { id: string; value: string; max: number }[];
    assert.ok(!c.prompt.includes("Kunal"), "only the value to shorten is sent");
    // first answer is too long -> must be rejected and retried with the fallback model
    return { items: items.map((x) => ({ id: x.id, short: n === 1 ? x.value : "Sunrise Public School Annexe, Kothrud, Pune" })) };
  });
  const r = await engine.fixIssues(
    issues.filter((i) => i.documentId === sr34.id || i.type !== "overflow"),
    documents,
    t.analysis,
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[1].model, DEFAULT_FALLBACK_MODEL);
  assert.deepEqual(r.value[0], { op: "fit_text", placeIds: [place("exam_centre")], documentIds: [sr34.id] });
  assert.deepEqual(r.value[1], { op: "set_value", placeId: centre.placeId, documentId: sr34.id, value: "Sunrise Public School Annexe, Kothrud, Pune" });
  assert.equal(r.value.length, 2, "missing and duplicate issues produce no ops");
  assert.deepEqual(
    r.usage.map((u) => u.usedFallback),
    [false, true],
  );

  const fixedDocs = documents.map((d) => (d.id === sr34.id ? { ...d, values: { ...d.values, [centre.placeId]: "Sunrise Public School Annexe, Kothrud, Pune" }, styles: { [centre.placeId]: { fit: true } } } : d));
  const after = engine.findIssues({ template: t.template, analysis: t.analysis, spreadsheet: sheet, matches, documents: fixedDocs, pageCounts: documents.map(() => 1) });
  assert.ok(!after.some((i) => i.id === centre.id));
});

test("fixIssues: extraPage shrinks the longest values of that document", async () => {
  const { t, sheet, documents, place } = await setup();
  const sr34 = bySr(sheet, documents, 34);
  const r = await engine.fixIssues([{ id: "x", type: "extraPage", documentId: sr34.id, placeId: place("exam_centre") }], documents, t.analysis);
  assert.equal(r.value.length, 1);
  const op = r.value[0];
  assert.equal(op.op, "fit_text");
  if (op.op === "fit_text") {
    assert.equal(op.placeIds[0], place("exam_centre"));
    assert.deepEqual(op.documentIds, [sr34.id]);
  }
});

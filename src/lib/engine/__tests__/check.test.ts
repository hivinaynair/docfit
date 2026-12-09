import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import type { FileMeta } from "@/lib/project/types";
import { AiCallError, DEFAULT_FALLBACK_MODEL } from "../ai/call";
import { engine } from "../index";
import { asEngineAnalysis } from "../template/analysis";
import { applyCheck, checkMarkers, type CheckAnswer } from "../template/check";
import { TEMPLATES } from "./helpers/oracle";
import { restoreAi, stubAi } from "./helpers/stub-ai";

const ht = (name: string) => new Uint8Array(readFileSync(join(TEMPLATES, `${name}.docx`)));
const meta = (name: string, b: Uint8Array): FileMeta => ({ name, size: b.length, ext: "docx" });
const picture = { data: new Uint8Array([1, 2, 3]), mediaType: "image/png" };

/** A template read with every candidate labelled "Field <id>". */
async function read() {
  stubAi((c) => {
    const ids = c.prompt.match(/CANDIDATE IDS \(\d+\): (.*)$/m)![1].split(", ");
    return { places: ids.map((id) => ({ id, action: "fill", label: `Field ${id}`, kind: "text", constant_value: null })) };
  });
  const b = ht("ht01_underscores");
  const r = await engine.readTemplate(b, meta("ht01.docx", b), async () => ({ pdf: new Uint8Array(), pageCount: 1 }));
  restoreAi();
  return { bytes: b, analysis: asEngineAnalysis(r.value.analysis!) };
}

const all = (n: number, over: Record<number, Partial<CheckAnswer["places"][number]>> = {}): CheckAnswer["places"] =>
  Array.from({ length: n }, (_, i) => ({ n: i + 1, verdict: "ok" as const, label: null, ...over[i + 1] }));

afterEach(restoreAi);

test("markers: one numbered value per place, and they fill", async () => {
  const { bytes, analysis } = await read();
  const { values, places } = checkMarkers(analysis);
  assert.equal(places.length, analysis.places.length);
  assert.equal(values[places[0].id], "[1]");
  assert.deepEqual(engine.checkMarkers(analysis), values);
  const filled = await engine.fillDocument({ templateDocx: bytes, analysis, values, styles: {}, labels: {} });
  assert.ok(filled.length > 1000);
});

test("all ok: nothing changes and nothing is reported", async () => {
  const { analysis } = await read();
  const r = applyCheck(analysis, { places: all(analysis.places.length), missed: [] });
  assert.equal(r.analysis, analysis);
  assert.equal(r.check, null);
  assert.equal(r.places.length, analysis.places.length);
});

test("a better name is taken; a place that is no blank is dropped and left alone when filling", async () => {
  const { bytes, analysis } = await read();
  const n = analysis.places.length;
  const second = analysis.places[1].id;
  const r = applyCheck(analysis, {
    places: all(n, { 1: { verdict: "wrong_label", label: "Seat Number:" }, 2: { verdict: "not_a_blank" } }),
    missed: [],
  });
  assert.equal(r.places[0].label, "Seat Number");
  assert.equal(r.places.length, n - 1);
  assert.ok(!r.places.some((p) => p.id === second));
  assert.equal(r.check, null);
  assert.equal(analysis.places.length, n, "the analysis passed in is not changed");
  const a = asEngineAnalysis(JSON.parse(JSON.stringify(r.analysis)));
  assert.equal(a.candidates.find((c) => c.id === second)!.action, "leave");
  await engine.fillDocument({ templateDocx: bytes, analysis: a, values: Object.fromEntries(a.places.map((p) => [p.id, "x"])), styles: {}, labels: {} });
});

test("missed blanks and wrong spots are only reported; nothing moves", async () => {
  const { analysis } = await read();
  const n = analysis.places.length;
  const r = applyCheck(analysis, {
    places: all(n, { 3: { verdict: "wrong_spot" } }),
    missed: [{ label: "Blood Group:" }, { label: "blood group" }, { label: analysis.places[0].label }, { label: "____" }],
  });
  assert.equal(r.analysis, analysis);
  assert.deepEqual(r.check, { missed: ["Blood Group"], unsure: [analysis.places[2].label] });
});

test("many places called no blank: none is dropped; a template with most values in the wrong spot is still reported", async () => {
  const { analysis } = await read();
  const n = analysis.places.length;
  const many = Object.fromEntries(Array.from({ length: Math.ceil(n / 3) }, (_, i) => [i + 1, { verdict: "not_a_blank" as const }]));
  const kept = applyCheck(analysis, { places: all(n, many), missed: [] });
  assert.equal(kept.analysis, analysis);
  assert.equal(kept.places.length, n);
  // a badly converted file: nearly every value off its line, and blanks missed
  const bad = Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [i + 2, { verdict: "wrong_spot" as const }]));
  const r = applyCheck(analysis, { places: all(n, bad), missed: [{ label: "Blood Group" }, { label: "Bus Route" }] });
  assert.equal(r.analysis, analysis);
  assert.equal(r.check?.unsure.length, n - 1);
  assert.deepEqual(r.check?.missed, ["Blood Group", "Bus Route"]);
});

test("checkTemplate: one call to the vision model with both pictures of each page", async () => {
  const { analysis } = await read();
  const n = analysis.places.length;
  const calls = stubAi(() => ({ places: all(n, { 1: { verdict: "wrong_label", label: "Seat Number" } }).slice(0, n - 1), missed: [{ label: "Blood Group" }] }));
  const r = await engine.checkTemplate({ analysis, original: [picture, picture], marked: [picture] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, DEFAULT_FALLBACK_MODEL);
  assert.deepEqual(calls[0].images, ["Picture A, page 1: as uploaded", "Picture B, page 1: with markers"]);
  assert.match(calls[0].prompt, /\[1\] = Field /);
  assert.equal(r.value.places[0].label, "Seat Number");
  assert.deepEqual(r.value.check, { missed: ["Blood Group"], unsure: [] });
  assert.equal(r.usage.length, 1);
});

test("checkTemplate: an unknown marker in the answer fails the call; no pictures means no call", async () => {
  const { analysis } = await read();
  const calls = stubAi(() => ({ places: [{ n: 999, verdict: "ok", label: null }], missed: [] }));
  await assert.rejects(engine.checkTemplate({ analysis, original: [picture], marked: [picture] }), AiCallError);
  assert.equal(calls.length, 1, "the vision model only: no second model");
  const none = await engine.checkTemplate({ analysis, original: [], marked: [] });
  assert.equal(none.value.check, null);
  assert.equal(calls.length, 1);
});

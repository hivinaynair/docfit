/** Detector recall against the ground truth of all 8 sample templates (no AI). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { analyzeXml } from "../template/detect";
import { openDocx } from "../template/docx";
import { measureCandidates } from "../template/capacity";
import { pageGeometry } from "../template/layout";
import { contentProblem } from "../template/read";
import { TEMPLATES, TEMPLATE_NAMES } from "./helpers/oracle";
import { align, loadTruth } from "./helpers/truth";

let found = 0;
let total = 0;

for (const name of TEMPLATE_NAMES) {
  test(`detector recall: ${name}`, async () => {
    const truth = loadTruth(join(TEMPLATES, `${name}.truth.json`));
    const o = await openDocx(new Uint8Array(readFileSync(join(TEMPLATES, `${name}.docx`))), "docx");
    assert.ok(o.ok);
    const a = analyzeXml(o.pkg.documentXml);
    assert.equal(contentProblem(a), null, "a hall ticket is a valid template");
    const al = align(truth, a.plain, a.internals);
    const missing = al.filter((x) => !x.candId).map((x) => `${x.truthId} (${x.note})`);
    found += al.length - missing.length;
    total += al.length;
    assert.deepEqual(missing, [], `missing places in ${name}`);

    const page = pageGeometry(a.body);
    assert.equal(page.size, "A4");
    const m = measureCandidates(a, o.pkg.styles, page);
    for (const [i, tp] of truth.places.entries()) {
      if (tp.action !== "fill") continue;
      const cap = m.get(al[i].candId!)?.capacity ?? 0;
      assert.ok(cap >= 3 && cap <= 120, `${name}/${tp.id}: capacity ${cap} out of range`);
      // the normal exam centre "Sunrise Public School, Kothrud, Pune" (36 chars) fits every template
      if (tp.id === "exam_centre") assert.ok(cap >= 36 && cap < 172, `${name}: exam centre capacity ${cap}`);
    }
  });
}

test("detector recall over all templates is 100%", () => {
  assert.equal(found, total);
  assert.ok(total >= 100, `expected 100+ truth places, saw ${total}`);
  console.log(`detector recall: ${found}/${total}`);
});

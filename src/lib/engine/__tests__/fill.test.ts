/**
 * Golden fill test: every sample template filled for all 42 sheet rows (40 students + 2 empty rows)
 * with the truth-file labelling (no AI), rendered with LibreOffice.
 */
import assert from "node:assert/strict";
import JSZip from "jszip";
import { after, describe, test } from "node:test";
import type { FilledDocument } from "@/lib/project/types";
import { engine } from "../index";
import type { EngineAnalysis } from "../template/analysis";
import { parseXml } from "../xml";
import { bySr, classList, documentsFor } from "./helpers/docs";
import { TEMPLATE_NAMES, oracleTemplate } from "./helpers/oracle";
import { pdfText, renderMany } from "./helpers/render";
import { restoreAi, stubAi } from "./helpers/stub-ai";

const SHORT_CENTRE = "Sunrise Public School Annexe, Kothrud, Pune";
const summary: string[] = [];

after(() => {
  restoreAi();
  console.log(summary.join("\n"));
});

async function docXml(docx: Uint8Array, part = "word/document.xml"): Promise<string> {
  const zip = await JSZip.loadAsync(docx);
  const xml = await zip.file(part)!.async("string");
  parseXml(xml); // well-formed
  return xml;
}

describe("golden fill", { concurrency: 4 }, () => {
  for (const name of TEMPLATE_NAMES) {
    test(name, { timeout: 600_000 }, async () => {
      const t = await oracleTemplate(name);
      const sheet = await classList();
      const { matches, documents } = documentsFor(t, sheet);
      const fill = (d: Pick<FilledDocument, "values" | "styles">) =>
        engine.fillDocument({ templateDocx: t.bytes, analysis: t.analysis, values: d.values, styles: d.styles, labels: {} });

      // 42 sheet rows: the 2 empty rows (sheet rows 22 and 23) become documents with nothing filled in
      const empty: FilledDocument = { id: "empty", rowIndex: -1, values: Object.fromEntries(matches.map((m) => [m.placeId, ""])), pageCount: 1, styles: {} };
      const all = [...documents.slice(0, 20), empty, empty, ...documents.slice(20)];
      assert.equal(all.length, 42);
      const filled = await Promise.all(all.map(fill));
      for (const f of filled) await docXml(f);
      const combined = await engine.combineDocx(filled);
      await docXml(combined);
      const renders = await renderMany([...filled, combined]);
      const pages = renders.slice(0, 42).map((r) => r.pageCount);
      const studentPages = [...pages.slice(0, 20), ...pages.slice(22)];

      const issues = engine.findIssues({ template: t.template, analysis: t.analysis, spreadsheet: sheet, matches, documents, pageCounts: studentPages });
      const overflowDocs = new Set(issues.filter((i) => i.type === "overflow").map((i) => i.documentId));
      documents.forEach((d, i) => {
        if (!overflowDocs.has(d.id)) assert.equal(studentPages[i], 1, `${name}: ${d.id} should be one page`);
        else assert.ok(studentPages[i] <= 2, `${name}: ${d.id} has ${studentPages[i]} pages`);
      });
      assert.equal(pages[20], 1, "empty row renders as the blank template");
      assert.equal(renders[42].pageCount, pages.reduce((a, b) => a + b, 0), "combined = one section per student");

      // values really are in the output
      const sr1 = bySr(sheet, documents, 1);
      const text1 = await pdfText(renders[documents.indexOf(sr1)].pdf);
      for (const v of ["Aarav Deshmukh", "1001", "B2610001"]) if (Object.values(sr1.values).includes(v)) assert.ok(text1.includes(v), `${name}: "${v}" printed`);
      assert.ok(!/\{\{|«|<</.test(text1.replace(/\{\{Principal Signature\}\}/g, "")), `${name}: no placeholder left`);
      assert.ok(!text1.includes("Riya Patil"), `${name}: last year's values replaced`);

      // Sr 34: the long exam centre is flagged (unless it grows a cell); fit + AI shortening fixes it
      const sr34 = bySr(sheet, documents, 34);
      const centre = t.placeOf.get("exam_centre")!;
      const flagged = issues.filter((i) => i.documentId === sr34.id && i.type === "overflow");
      // a centre in a table cell that can grow just wraps there: not an issue
      if ((t.analysis as EngineAnalysis).places.find((p) => p.id === centre)?.flow === "grows")
        assert.ok(!flagged.some((i) => i.placeId === centre), `${name}: Sr 34 exam centre wraps in its cell, not flagged`);
      else {
        assert.ok(flagged.some((i) => i.placeId === centre), `${name}: Sr 34 exam centre flagged`);
        stubAi((c) => ({ items: (JSON.parse(c.prompt.slice(c.prompt.indexOf("["))) as { id: string }[]).map((x) => ({ id: x.id, short: SHORT_CENTRE })) }));
        const ops = (await engine.fixIssues(flagged, documents, t.analysis)).value;
        restoreAi();
        assert.ok(ops.some((o) => o.op === "fit_text" && o.placeIds.includes(centre)));
        const fixed: FilledDocument = { ...sr34, values: { ...sr34.values }, styles: {} };
        for (const o of ops) {
          if (o.op === "fit_text") for (const p of o.placeIds) fixed.styles[p] = { ...fixed.styles[p], fit: true };
          if (o.op === "set_value") fixed.values[o.placeId] = o.value;
        }
        assert.equal(fixed.values[centre], SHORT_CENTRE);

        // a value that fits once shrunk: fit alone fixes it
        const fitOnly = issues.find((i) => i.type === "overflow" && !(i.documentId === sr34.id && i.placeId === centre));
        const fitDocs: FilledDocument[] = [fixed];
        if (fitOnly) {
          const d = documents.find((x) => x.id === fitOnly.documentId)!;
          const r = await engine.fixIssues(
            issues.filter((i) => i.documentId === d.id && i.type === "overflow"),
            documents,
            t.analysis,
          );
          const fitOps = r.value.filter((o) => o.op === "fit_text");
          if (fitOps.length === r.value.length) {
            const styles: FilledDocument["styles"] = {};
            for (const o of fitOps) if (o.op === "fit_text") for (const p of o.placeIds) styles[p] = { fit: true };
            fitDocs.push({ ...d, styles });
          }
        }
        const refilled = await Promise.all(fitDocs.map(fill));
        const rerender = await renderMany(refilled);
        const after = engine.findIssues({ template: t.template, analysis: t.analysis, spreadsheet: sheet, matches, documents: fitDocs, pageCounts: rerender.map((r) => r.pageCount) });
        for (const d of fitDocs) {
          const left = after.filter((i) => i.documentId === d.id && (i.type === "overflow" || i.type === "extraPage"));
          assert.deepEqual(left, [], `${name}: ${d.id} fixed after fit`);
        }
        rerender.forEach((r) => assert.equal(r.pageCount, 1));
        if (fitDocs[1]) assert.match(await docXml(refilled[1]), /<w:sz w:val="\d+"\/>/);
      }

      summary.push(
        `${name.padEnd(24)} pages=${pages.filter((p) => p === 1).length}/42 single  overflow docs=${overflowDocs.size}  issues=${issues.length} (${["overflow", "missing", "duplicate", "extraPage"].map((k) => `${k} ${issues.filter((i) => i.type === k).length}`).join(", ")})`,
      );
    });
  }
});

test("Devanagari values get a Devanagari font with Mangal as Word's fallback", async () => {
  const t = await oracleTemplate("ht07_mixed_marathi");
  const sheet = await classList();
  const { documents } = documentsFor(t, sheet);
  const sr9 = bySr(sheet, documents, 9);
  const name = sr9.values[t.placeOf.get("student_name")!];
  assert.match(name, /[ऀ-ॿ]/);
  const docx = await engine.fillDocument({ templateDocx: t.bytes, analysis: t.analysis, values: sr9.values, styles: {}, labels: {} });
  const xml = await docXml(docx);
  const run = xml.slice(xml.lastIndexOf("<w:r>", xml.indexOf(name)), xml.indexOf(name));
  assert.match(run, /w:ascii="Noto Sans Devanagari"/);
  assert.match(run, /w:cs="Noto Sans Devanagari"/);
  assert.match(run, /w:hint="cs"/);
  assert.match(await docXml(docx, "word/fontTable.xml"), /w:name="Noto Sans Devanagari"><w:altName w:val="Mangal"\/>/);
});

test("styles and label renames", async () => {
  const t = await oracleTemplate("ht01_underscores");
  const sheet = await classList();
  const { documents } = documentsFor(t, sheet);
  const d = documents[0];
  const name = t.placeOf.get("student_name")!;
  const std = t.placeOf.get("std")!;
  const docx = await engine.fillDocument({
    templateDocx: t.bytes,
    analysis: t.analysis,
    values: d.values,
    styles: { [name]: { bold: true, italic: true, sizeStep: 1, align: "center" } },
    labels: { [std]: "Class" },
  });
  const xml = await docXml(docx);
  const at = xml.indexOf("Aarav Deshmukh");
  const run = xml.slice(xml.lastIndexOf("<w:r>", at), at);
  assert.match(run, /<w:b\/>/);
  assert.match(run, /<w:i\/>/);
  assert.match(run, /<w:sz w:val="28"\/>/, "12 pt -> 14 pt");
  // centred inside the line: padding leader before the value
  assert.match(xml.slice(xml.lastIndexOf("<w:p>", at), at), /_{3,}<\/w:t><\/w:r><w:r>/);
  assert.ok(xml.includes(">Class<") || xml.includes(">Class</w:t>"), "label renamed");
  assert.ok(!/>Std<\/w:t>/.test(xml));
  const [r] = await renderMany([docx]);
  assert.equal(r.pageCount, 1);
  const text = await pdfText(r.pdf);
  assert.match(text, /Class:/);
});

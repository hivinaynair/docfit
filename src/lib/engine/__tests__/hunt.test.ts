/** Matching and review checks found by breaking the app (Dec 2026); no AI. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FilledDocument, Match, Spreadsheet } from "@/lib/project/types";
import { isEmptySource } from "@/lib/project/derive";
import { matchPrompt, validateMatches } from "../match";
import { fillRatio, findIssues } from "../review/issues";
import type { EngineAnalysis } from "../template/analysis";
import { classList } from "./helpers/docs";
import { oracleTemplate } from "./helpers/oracle";

test("matching: a long column name, or one with a | in it, is found again in the AI's answer", async () => {
  const base = await classList();
  const long = "Name of the student as written in the school leaving certificate (in capital letters)";
  const piped = "Father | Guardian";
  const sheet: Spreadsheet = { ...base, columns: base.columns.map((c, i) => (i === 0 ? { ...c, name: long } : i === 1 ? { ...c, name: piped } : c)) };
  const t = await oracleTemplate("ht01_underscores");
  const header = matchPrompt(t.analysis as EngineAnalysis, sheet)
    .split("\n")
    .find((l) => l.startsWith("| "))!
    .split(" | ")
    .map((s) => s.replace(/^\| | \|$/g, ""));
  // the AI answers with the names as the prompt showed them
  const [p0, p1] = t.analysis.places.map((p) => p.id);
  const none = { type: "none" as const, columns: [], separator: null, text: null, confidence: "high" as const };
  const out = validateMatches(
    {
      matches: t.analysis.places.map((x) =>
        x.id === p0 || x.id === p1 ? { ...none, place_id: x.id, type: "column" as const, columns: [header[x.id === p0 ? 0 : 1]] } : { ...none, place_id: x.id },
      ),
    },
    t.analysis as EngineAnalysis,
    sheet,
  );
  assert.ok(Array.isArray(out), String(out));
  const source = (id: string) => (out as Match[]).find((m) => m.placeId === id)!.source;
  assert.deepEqual(source(p0), { kind: "column", columnId: sheet.columns[0].id });
  assert.deepEqual(source(p1), { kind: "column", columnId: sheet.columns[1].id });
});

test("review: a value with line breaks does not fit a one-line place; text of spaces alone is nothing to fill", async () => {
  const t = await oracleTemplate("ht05_colon_only");
  const an = t.analysis as EngineAnalysis;
  const place = an.places.find((p) => p.capacity && p.capacity > 20 && p.flow !== "grows")!;
  assert.ok(place, "a one-line place");
  assert.ok(fillRatio(an, place, "Sunrise School") <= 1);
  assert.ok(fillRatio(an, place, "Sunrise School\nKothrud\nPune") > 1, "three lines in a one-line place");
  assert.ok(fillRatio(an, place, "Sunrise School\n") <= 1, "a trailing line break is not a second line");

  assert.equal(isEmptySource({ kind: "text", text: "  " }), true);
  const doc: FilledDocument = { id: "d1", rowIndex: 0, values: { [place.id]: "  " }, styles: {}, pageCount: 1 };
  const matches: Match[] = [{ placeId: place.id, source: { kind: "text", text: "  " }, unsure: false }];
  const found = findIssues({ template: t.template, analysis: an, spreadsheet: {} as Spreadsheet, matches, documents: [doc], pageCounts: [1] });
  assert.deepEqual(found.filter((i) => i.type === "missing"), []);
});

test("template: a line of dashes across the page is a divider, not a blank", async () => {
  const { analyzeXml } = await import("../template/detect");
  const p = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const xml = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p("SUNRISE SCHOOL")}${p("-".repeat(50))}${p("Name: ---------------")}<w:sectPr/></w:body></w:document>`;
  const leaders = analyzeXml(xml).candidates.filter((c) => c.rule === "leader");
  assert.equal(leaders.length, 1);
});

test("template: a title joined by a long dash keeps both halves; \"Name - Ram\" is still a filled-in blank", async () => {
  const { analyzeXml } = await import("../template/detect");
  const p = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const doc = (t: string) => `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p(t)}<w:sectPr/></w:body></w:document>`;
  assert.equal(analyzeXml(doc("Greenfield School — Admission Form 2026")).candidates.length, 0);
  assert.equal(analyzeXml(doc("Name - Ram Kumar")).candidates.length, 1);
  assert.equal(analyzeXml(doc("Name – Ram Kumar")).candidates.length, 1);
});

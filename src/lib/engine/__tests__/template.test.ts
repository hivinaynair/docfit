/** Template validation and readTemplate with a stubbed AI (no network). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import type { FileMeta } from "@/lib/project/types";
import { DEFAULT_FALLBACK_MODEL, DEFAULT_MODEL } from "../ai/call";
import { engine } from "../index";
import type { RenderDocx } from "../contract";
import { asEngineAnalysis } from "../template/analysis";
import { fakeEncryptedOoxml, fakeLegacyDoc, withBody } from "./helpers/files";
import { TEMPLATES } from "./helpers/oracle";
import { restoreAi, stubAi } from "./helpers/stub-ai";

const ht = (name: string) => new Uint8Array(readFileSync(join(TEMPLATES, `${name}.docx`)));
const meta = (name: string, b: Uint8Array): FileMeta => ({ name, size: b.length, ext: name.split(".").pop()!.toLowerCase() });
const fakeRender: RenderDocx = async () => ({ pdf: new Uint8Array(), pageCount: 1 });
const problemOf = async (b: Uint8Array, name: string) => {
  const r = await engine.readTemplate(b, meta(name, b), fakeRender);
  return r.value.result.kind === "problem" ? r.value.result.problem : "ok";
};

/** Answers the labelling prompt: blanks with a hint are filled, signatures/photos left. */
function labelAnswer(prompt: string) {
  const ids = prompt.match(/CANDIDATE IDS \(\d+\): (.*)$/m)![1].split(", ");
  return { places: ids.map((id) => ({ id, action: "fill", label: `Field ${id}`, kind: "text", constant_value: null })) };
}

afterEach(restoreAi);

test("wrong types: .doc, .pdf, .dotx, .docm, legacy binary, image", async () => {
  const docx = ht("ht01_underscores");
  assert.equal(await problemOf(docx, "hall.doc"), "wrongType");
  assert.equal(await problemOf(docx, "hall.dotx"), "wrongType");
  assert.equal(await problemOf(docx, "hall.pdf"), "wrongType");
  assert.equal(await problemOf(new TextEncoder().encode("%PDF-1.7\n..."), "hall.docx"), "wrongType");
  assert.equal(await problemOf(fakeLegacyDoc(), "hall.docx"), "wrongType");
  const dotx = await withBody(docx, "<w:p><w:r><w:t>x</w:t></w:r></w:p>", "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml");
  assert.equal(await problemOf(dotx, "renamed.docx"), "wrongType");
  const docm = await withBody(docx, "<w:p><w:r><w:t>x</w:t></w:r></w:p>", "application/vnd.ms-word.document.macroEnabled.main+xml");
  assert.equal(await problemOf(docm, "renamed.docx"), "wrongType");
});

test("locked (encrypted OOXML), readFailed (broken zip)", async () => {
  assert.equal(await problemOf(fakeEncryptedOoxml(), "secret.docx"), "locked");
  const broken = ht("ht01_underscores").slice(0, 2000);
  assert.equal(await problemOf(broken, "broken.docx"), "readFailed");
});

test("scan: a docx that is only an image, or has no text", async () => {
  const docx = ht("ht01_underscores");
  const image = await withBody(
    docx,
    `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="5000000" cy="7000000"/><wp:docPr id="1" name="scan"/></wp:inline></w:drawing></w:r></w:p>`,
  );
  assert.equal(await problemOf(image, "scan.docx"), "scan");
  assert.equal(await problemOf(await withBody(docx, "<w:p/><w:p><w:r><w:t> </w:t></w:r></w:p>"), "blank.docx"), "scan");
});

test("looksLikeSpreadsheet: a docx that is a table of data rows", async () => {
  const cell = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
  const rows = [["Roll No", "Student Name", "Div", "DOB"], ...Array.from({ length: 30 }, (_, i) => [String(1001 + i), `Student ${i + 1} Name`, "A", "14/03/2011"])];
  const tbl = `<w:tbl><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="4000"/><w:gridCol w:w="1000"/><w:gridCol w:w="2000"/></w:tblGrid>${rows.map((r) => `<w:tr>${r.map(cell).join("")}</w:tr>`).join("")}</w:tbl><w:p/>`;
  const list = await withBody(ht("ht01_underscores"), `<w:p><w:r><w:t>Class 10 list</w:t></w:r></w:p>${tbl}`);
  assert.equal(await problemOf(list, "list.docx"), "looksLikeSpreadsheet");
});

test("readTemplate ok: places, capacity, page size, page count from render, usage", async () => {
  const calls = stubAi((c) => labelAnswer(c.prompt));
  const b = ht("ht01_underscores");
  let rendered = 0;
  const r = await engine.readTemplate(b, meta("ht01.docx", b), async () => {
    rendered++;
    return { pdf: new Uint8Array(), pageCount: 1 };
  });
  assert.equal(rendered, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, DEFAULT_MODEL);
  assert.ok(!/Aarav|Deshmukh/.test(calls[0].prompt), "no student data in the labelling prompt");
  const res = r.value.result;
  assert.equal(res.kind, "ok");
  if (res.kind !== "ok") return;
  assert.equal(res.template.pageSize, "A4");
  assert.equal(res.template.pageCount, 1);
  assert.ok(res.template.places.length >= 9);
  assert.ok(res.template.places.every((p) => (p.capacity ?? 0) > 0));
  const a = asEngineAnalysis(r.value.analysis!);
  assert.equal(JSON.parse(JSON.stringify(a)).fingerprint, a.fingerprint, "analysis is plain JSON");
  assert.deepEqual(r.usage, [{ model: DEFAULT_MODEL, inputTokens: 100, outputTokens: 50, costUsd: 0.0001, usedFallback: false }]);
});

test("invalid AI answer (missing id) is retried once with the fallback model", async () => {
  const calls = stubAi((c, n) => {
    const out = labelAnswer(c.prompt);
    if (n === 1) out.places.pop();
    return out;
  });
  const b = ht("ht02_table_cells");
  const r = await engine.readTemplate(b, meta("ht02.docx", b), fakeRender);
  assert.equal(r.value.result.kind, "ok");
  assert.deepEqual(
    calls.map((c) => c.model),
    [DEFAULT_MODEL, DEFAULT_FALLBACK_MODEL],
  );
  assert.deepEqual(
    r.usage.map((u) => u.usedFallback),
    [false, true],
  );
});

test("invalid kind and model errors fall back; env overrides the models", async () => {
  process.env.DOCFIT_AI_MODEL = "test/primary";
  process.env.DOCFIT_AI_FALLBACK_MODEL = "test/fallback";
  try {
    const calls = stubAi((c, n) => {
      if (n === 1) throw new Error("gateway timeout");
      return labelAnswer(c.prompt);
    });
    const b = ht("ht05_colon_only");
    const r = await engine.readTemplate(b, meta("ht05.docx", b), fakeRender);
    assert.equal(r.value.result.kind, "ok");
    assert.deepEqual(
      calls.map((c) => c.model),
      ["test/primary", "test/fallback"],
    );

    // both fail (bad kind, then an error): the detector's hints still label the template
    stubAi((c, n) => {
      if (n === 1) return { places: labelAnswer(c.prompt).places.map((p) => ({ ...p, kind: "colour" })) };
      throw new Error("down");
    });
    const r2 = await engine.readTemplate(b, meta("ht05.docx", b), fakeRender);
    assert.equal(r2.value.result.kind, "ok");
    assert.equal(r2.usage.length, 2);
    if (r2.value.result.kind === "ok") assert.ok(r2.value.result.template.places.length >= 5);
  } finally {
    delete process.env.DOCFIT_AI_MODEL;
    delete process.env.DOCFIT_AI_FALLBACK_MODEL;
  }
});

test("render failure is readFailed", async () => {
  stubAi((c) => labelAnswer(c.prompt));
  const b = ht("ht01_underscores");
  const r = await engine.readTemplate(b, meta("ht01.docx", b), async () => {
    throw new Error("renderer down");
  });
  assert.deepEqual(r.value.result, { kind: "problem", problem: "readFailed" });
});

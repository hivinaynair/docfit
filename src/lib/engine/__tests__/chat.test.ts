/** Ask AI chat: prompt contents, validation/fallback and mapping to EditOps (stubbed AI). */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { ApplyTo, FilledDocument } from "@/lib/project/types";
import { DEFAULT_FALLBACK_MODEL } from "../ai/call";
import type { ChatContext } from "../contract";
import { engine } from "../index";
import { classList, documentsFor } from "./helpers/docs";
import { oracleTemplate } from "./helpers/oracle";
import { restoreAi, stubAi } from "./helpers/stub-ai";

afterEach(restoreAi);

const op = (o: Record<string, unknown>) => ({
  place_ids: [],
  scope: "selection",
  pages: null,
  bold: null,
  italic: null,
  underline: null,
  font: null,
  color: null,
  size_step: null,
  align: null,
  fit: null,
  ...o,
});

async function ctx(applyTo: ApplyTo, pick: (docs: FilledDocument[]) => FilledDocument[], history: ChatContext["history"] = []) {
  const t = await oracleTemplate("ht08_tricky");
  const sheet = await classList();
  const { documents } = documentsFor(t, sheet);
  const context: ChatContext = { template: t.template, analysis: t.analysis, documents: pick(documents), applyTo, history };
  return { t, documents, context, place: (id: string) => t.placeOf.get(id)! };
}

test("this page: current values are sent, other students are not; set_style maps to the selection", async () => {
  const { context, place, documents } = await ctx("this", (d) => [d[1]], [
    { role: "user", text: "Make the names bold" },
    { role: "ai", text: "Done: names are bold." },
  ]);
  const calls = stubAi(() => ({ reply: "The name is now bigger.", ops: [op({ type: "set_style", place_ids: [place("student_name")], size_step: 1 })] }));
  const r = await engine.chat("make it bigger too", context);
  const prompt = calls[0].prompt;
  assert.ok(prompt.includes(documents[1].values[place("student_name")]), "current page values are in the prompt");
  assert.ok(!prompt.includes(documents[0].values[place("student_name")]), "other students are not");
  assert.ok(prompt.includes("TEACHER: Make the names bold") && prompt.includes("YOU: Done: names are bold."), "history is sent");
  assert.deepEqual(r.value.ops, [{ op: "set_style", placeIds: [place("student_name")], documentIds: [documents[1].id], style: { sizeStep: 1 } }]);
  assert.deepEqual(r.value.reply, { kind: "done", text: "The name is now bigger.", styles: { [place("student_name")]: { sizeStep: 1 } } });
});

test("all pages: no student data in the prompt; 'all' scope and set_value by another place's value", async () => {
  const { context, place, documents } = await ctx("all", (d) => d);
  const divB = documents.filter((d) => d.values[place("div")] === "B");
  assert.ok(divB.length > 3);
  const calls = stubAi(() => ({
    reply: "Exam centre changed to Grand Hall for Div B.",
    ops: [{ type: "set_value", place_id: place("exam_centre"), value: "Grand Hall", where: { page: null, place_id: place("div"), equals: "b" } }],
  }));
  const r = await engine.chat("Change the exam centre for Div B students to Grand Hall", context);
  for (const d of documents.slice(0, 5)) assert.ok(!calls[0].prompt.includes(d.values[place("student_name")]));
  assert.deepEqual(
    r.value.ops,
    divB.map((d) => ({ op: "set_value", placeId: place("exam_centre"), documentId: d.id, value: "Grand Hall" })),
  );
});

test("act on 'this page' fit requests: fit_text over the page's places", async () => {
  const { context, documents, t } = await ctx("this", (d) => [d[3]]);
  const all = t.analysis.places.map((p) => p.id);
  const calls = stubAi(() => ({ reply: "I'll shrink long text on this page.", ops: [{ type: "fit_text", place_ids: all, scope: "selection", pages: null }] }));
  const r = await engine.chat("Make this page's text smaller so it fits", context);
  assert.match(calls[0].instructions, /Act, don't ask/);
  assert.deepEqual(r.value.ops, [{ op: "fit_text", placeIds: all, documentIds: [documents[3].id] }]);
  assert.equal(r.value.reply.kind, "done");
});

test("label rename, clarify, unsupported", async () => {
  const { context, place } = await ctx("all", (d) => d);
  stubAi(() => ({ reply: "Renamed.", ops: [{ type: "set_label", place_id: place("hall_ticket_no"), label: "Hall Ticket No." }] }));
  const r1 = await engine.chat("Change 'Admit Card No.' to 'Hall Ticket No.' everywhere", context);
  assert.deepEqual(r1.value.ops, [{ op: "set_label", placeId: place("hall_ticket_no"), label: "Hall Ticket No." }]);
  assert.deepEqual(r1.value.reply.labels, { [place("hall_ticket_no")]: "Hall Ticket No." });

  stubAi(() => ({ reply: "Which date?", ops: [{ type: "clarify", question: "Which date do you mean?", options: ["Date of birth", "Date of issue"] }] }));
  const r2 = await engine.chat("Make the date bigger", context);
  assert.deepEqual(r2.value, { reply: { kind: "clarify", text: "Which date do you mean?", options: ["Date of birth", "Date of issue"] }, ops: [] });

  stubAi(() => ({ reply: "I can't remove lines from the template.", ops: [{ type: "unsupported", reason: "layout" }] }));
  const r3 = await engine.chat("Remove the principal's signature line", context);
  assert.deepEqual(r3.value, { reply: { kind: "done", text: "I can't remove lines from the template." }, ops: [] });
});

test("pages outside the selection ask the teacher to select them", async () => {
  const { context, place } = await ctx("this", (d) => [d[1]]);
  stubAi(() => ({ reply: "Bigger on pages 3 and 4.", ops: [op({ type: "set_style", place_ids: [place("issue_date")], scope: "pages", pages: [3, 4], size_step: 1 })] }));
  const r = await engine.chat("Make the date of issue 2 points bigger on pages 3 and 4", context);
  assert.equal(r.value.reply.kind, "clarify");
  assert.match(r.value.reply.text, /Pages 3, 4/);
  assert.deepEqual(r.value.ops, []);
});

test("unknown place ids fail validation and go to the fallback model", async () => {
  const { context, place } = await ctx("all", (d) => d);
  const calls = stubAi((_, n) => ({ reply: "Bold.", ops: [op({ type: "set_style", place_ids: [n === 1 ? "student_name" : place("student_name")], bold: true })] }));
  const r = await engine.chat("Make all names bold", context);
  assert.equal(calls[1].model, DEFAULT_FALLBACK_MODEL);
  assert.deepEqual(r.value.ops, [{ op: "set_style", placeIds: [place("student_name")], documentIds: "all", style: { bold: true } }]);
  assert.deepEqual(
    r.usage.map((u) => u.usedFallback),
    [false, true],
  );
});

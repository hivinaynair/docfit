/** No-API self-test: detector recall on every truth file + oracle predictions must score 100%. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { analyze } from "./detect.ts";
import { ROOT } from "./llm.ts";
import { loadTruth, align, scoreLabels, matchTruthPlaces, scoreMatches } from "./score.ts";
import { scoreChat, normalizeOps, type ChatCase } from "./chat.ts";
import type { Place } from "./label.ts";
import type { Match } from "./match.ts";

let fail = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
  if (!ok) fail++;
};

const dirs = [join(ROOT, "fixtures"), join(ROOT, "..", "..", "samples", "templates")];
for (const dir of dirs) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".truth.json")).sort()) {
    const truth = loadTruth(join(dir, f));
    const docx = join(dir, truth.template);
    if (!existsSync(docx)) {
      console.log(`skip ${f}: ${truth.template} missing`);
      continue;
    }
    const a = await analyze(readFileSync(docx));
    const al = align(truth, a.plain, a.internals);
    const miss = al.filter((x) => !x.candId);
    check(miss.length === 0, `${f}: detector recall ${al.length - miss.length}/${al.length}${miss.length ? " missing " + miss.map((m) => `${m.truthId} (${m.note})`).join("; ") : ""}`);
    const dupes = al.filter((x, i) => x.candId && al.findIndex((y) => y.candId === x.candId) !== i);
    if (dupes.length) console.log(`     note: truth places sharing a candidate: ${dupes.map((d) => d.truthId).join(", ")}`);
    // oracle labels
    const places: Place[] = a.candidates.map((c) => {
      const i = al.findIndex((x) => x.candId === c.id);
      const tp = i >= 0 ? truth.places[i] : undefined;
      return tp
        ? { id: c.id, action: tp.action, label: tp.label_keywords[0] ?? tp.id, kind: tp.kind as Place["kind"], constant_value: null }
        : { id: c.id, action: "leave", label: "static", kind: "static", constant_value: null };
    });
    const s = scoreLabels(truth, al, a.internals, places);
    check(s.actionAcc === 1 && s.labelAcc === 1 && s.falseFills === 0, `${f}: oracle label score action=${s.actionAcc} label=${s.labelAcc} ff=${s.falseFills}`);
    const exp = matchTruthPlaces(truth);
    const ms: Match[] = exp.map((e) => ({
      place_id: e.id,
      confidence: "high",
      source: Array.isArray(e.column)
        ? { type: "join", columns: e.column, separator: " - " }
        : e.column.startsWith("CONSTANT:")
          ? { type: "constant", text: e.column.slice(9) }
          : { type: "column", column: e.column },
    }));
    check(scoreMatches(exp, ms).acc === 1, `${f}: oracle match score`);
  }
}

// chat: expected ops fed back as predictions must pass
const cfg = JSON.parse(readFileSync(join(ROOT, "fixtures", process.argv[2] ?? "chat_cases.json"), "utf8"));
for (const c of cfg.cases as ChatCase[]) {
  const e = c.expect[0];
  const pick = (v: unknown) => (Array.isArray(v) ? v[0] : v === "~red" ? "#FF0000" : v);
  const f = Object.fromEntries(Object.entries(e.fields ?? {}).map(([k, v]) => [k, pick(v)]));
  const tgt = typeof e.target === "string" ? { place_id: e.target, static_text: null } : { place_id: null, static_text: e.target?.static_text ?? null };
  const scope = e.scope?.startsWith("chosen_pages") ? "chosen_pages" : (e.scope ?? "all_pages");
  const pages = e.scope?.startsWith("chosen_pages") ? JSON.parse(e.scope.slice("chosen_pages:".length)) : null;
  let wire: any;
  switch (e.type) {
    case "set_style":
      wire = { type: e.type, target: tgt, scope, pages, bold: null, italic: null, underline: null, font_size_pt: null, font_size_delta_pt: null, color_hex: null, align: null, case: null, ...f };
      break;
    case "set_format":
      wire = { type: e.type, place_id: e.target, scope, pages, date_format: null, number_format: null, ...f };
      break;
    case "set_value":
      wire = { type: e.type, place_id: e.target, value: f.value, where: { document_index: null, ...(f.where as object) } };
      break;
    case "replace_text":
      wire = { type: e.type, find: tgt.static_text, replace: f.replace };
      break;
    case "fit_text":
      wire = { type: e.type, place_id: e.target ?? "student_name", scope, pages, strategy: f.strategy };
      break;
    case "clarify":
      wire = { type: e.type, question: "Which one?", options: ["a", "b"] };
      break;
    default:
      wire = { type: e.type, reason: "not supported" };
  }
  const sc = scoreChat(c, normalizeOps({ reply: "ok", ops: [wire] }), ["Aarav Sharma", "Ananya Iyer"]);
  check(sc.pass, `chat oracle ${c.id}`);
  // and an obviously wrong answer must fail
  const bad = scoreChat(c, normalizeOps({ reply: "", ops: [{ type: "unsupported", reason: "x" }] }), []);
  if (e.type !== "unsupported") check(!bad.pass, `chat wrong-answer fails ${c.id}`);
}
console.log(fail ? `\n${fail} FAILED` : "\nall ok");
process.exit(fail ? 1 : 0);

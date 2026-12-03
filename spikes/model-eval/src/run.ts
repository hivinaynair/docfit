/**
 * Model-comparison harness.
 *
 *   AI_GATEWAY_API_KEY=... npx tsx src/run.ts --models a,b,c --templates all|fixtures|ht01,... \
 *       --tasks label,match,chat --repeats 1 --budget 1.00 [--dry-run]
 *
 * Other flags: --concurrency 4  --reasoning portable|provider|default  --level low
 *              --sheet <xlsx>  --chat-cases <json>  --cases c01,c05  --reasoning-allowance 1000  --refresh-prices
 */
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { z } from "zod";
import { analyze, type Analysis } from "./detect.ts";
import { LABEL_INSTRUCTIONS, LabelSchema, labelPrompt, labelTemplate, checkCoverage } from "./label.ts";
import { MATCH_INSTRUCTIONS, MatchSchema, matchPrompt, matchColumns } from "./match.ts";
import { CHAT_INSTRUCTIONS, ChatSchema, chatPrompt, planEdits, scoreChat, staticTextsFromRendered, type ChatCase, type ChatContext } from "./chat.ts";
import { ROOT, loadPricing, priceOf, estTokens, type ReasoningMode, type CallResult } from "./llm.ts";
import { loadTruth, align, scoreLabels, matchTruthPlaces, scoreMatches, type Truth, type Alignment, type LabelScore, type MatchScore } from "./score.ts";
import { readSheet } from "./sheet.ts";

const SAMPLES = join(ROOT, "..", "..", "samples");
const FIXTURES = join(ROOT, "fixtures");

// ---------------------------------------------------------------- args
function parseArgs(argv: string[]) {
  const a: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith("--")) continue;
    const key = k.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) a[key] = true;
    else (a[key] = next), i++;
  }
  return a;
}
const args = parseArgs(process.argv.slice(2));
const MODELS = String(args.models ?? "alibaba/qwen3.7-flash").split(",").map((s) => s.trim()).filter(Boolean);
const TASKS = String(args.tasks ?? "label,match").split(",").map((s) => s.trim()) as ("label" | "match" | "chat")[];
const REPEATS = Number(args.repeats ?? 1);
const BUDGET = Number(args.budget ?? 1.0);
const DRY = !!args["dry-run"];
const CONCURRENCY = Number(args.concurrency ?? 4);
const REASONING = String(args.reasoning ?? "portable") as ReasoningMode;
const LEVEL = String(args.level ?? "low");
const ALLOWANCE = Number(args["reasoning-allowance"] ?? 1000);
const MAX_OUT = { label: Number(args["max-output"] ?? 4000), match: 2000, chat: 1500 };
const EXPECTED_OUT = { label: 1500, match: 600, chat: 300 }; // + reasoning allowance (dry-run projection)

// ---------------------------------------------------------------- templates
interface Tpl {
  name: string;
  truth: Truth;
  docx: string;
  sheet: string;
  a: Analysis;
  alignment: Alignment[];
  recall: number;
}

function truthFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".truth.json"))
    .sort()
    .map((f) => join(dir, f));
}

function selectTruths(sel: string): string[] {
  const sampleT = truthFiles(join(SAMPLES, "templates"));
  const fixT = truthFiles(FIXTURES);
  if (sel === "all") return sampleT.length ? sampleT : fixT;
  if (sel === "fixtures") return fixT;
  if (sel === "samples") return sampleT;
  const pool = [...sampleT, ...fixT];
  return sel.split(",").map((n) => {
    const hit = pool.find((p) => basename(p).startsWith(n.trim()));
    if (!hit) throw new Error(`template '${n}' not found (looked in samples/templates and fixtures)`);
    return hit;
  });
}

function sheetFor(truthPath: string): string {
  if (args.sheet) return String(args.sheet);
  if (truthPath.startsWith(FIXTURES)) return join(FIXTURES, "students.xlsx");
  return join(SAMPLES, "spreadsheets", "class10_students.xlsx");
}

async function loadTemplate(truthPath: string): Promise<Tpl> {
  const truth = loadTruth(truthPath);
  let docx = join(dirname(truthPath), truth.template);
  if (!existsSync(docx)) docx = join(SAMPLES, "templates", truth.template);
  const a = await analyze(readFileSync(docx));
  const alignment = align(truth, a.plain, a.internals);
  const found = alignment.filter((x) => x.candId).length;
  return { name: basename(truthPath).replace(/\.truth\.json$/, ""), truth, docx, sheet: sheetFor(truthPath), a, alignment, recall: truth.places.length ? found / truth.places.length : 1 };
}

// ---------------------------------------------------------------- jobs
interface Job {
  model: string;
  task: "label" | "match" | "chat";
  key: string; // template name or chat case id
  repeat: number;
  inputTokensEst: number;
  maxOut: number;
  run: () => Promise<{ result: CallResult<any>; score?: unknown; extra?: Record<string, unknown> }>;
}

const schemaTokens = (s: z.ZodTypeAny) => estTokens(JSON.stringify(z.toJSONSchema(s)));
const SCHEMA_TOK = { label: schemaTokens(LabelSchema), match: schemaTokens(MatchSchema), chat: schemaTokens(ChatSchema) };

function rowValue(headers: string[], row: string[], col: string | string[]): string {
  const get = (h: string) => row[headers.findIndex((x) => x.trim().toLowerCase() === h.trim().toLowerCase())] ?? "";
  if (Array.isArray(col)) return col.map(get).join(" - ");
  if (col.startsWith("CONSTANT:")) return col.slice(9);
  if (col.includes(" + ")) return col.split(" + ").map(get).join(" ");
  return get(col);
}

async function main() {
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY && !DRY)
    console.warn("! HTTPS_PROXY is set but NODE_USE_ENV_PROXY is not: Node's fetch will bypass the proxy (gateway answers 'Unauthenticated'). Run with NODE_USE_ENV_PROXY=1 (or `npm run eval --`).");
  await loadPricing(!!args["refresh-prices"]);
  const tplSel = String(args.templates ?? "all");
  const tpls: Tpl[] = [];
  if (TASKS.includes("label") || TASKS.includes("match")) for (const t of selectTruths(tplSel)) tpls.push(await loadTemplate(t));

  // chat cases
  let chatCases: ChatCase[] = [];
  let chatCtxBase: Omit<ChatContext, "scope" | "page" | "pageValues"> | null = null;
  let chatTpl: Tpl | null = null;
  let chatRows: { headers: string[]; rows: string[][] } | null = null;
  let chatDefaultPage = 2;
  if (TASKS.includes("chat")) {
    const cfg = JSON.parse(readFileSync(String(args["chat-cases"] ?? join(FIXTURES, "chat_cases.json")), "utf8"));
    chatCases = cfg.cases;
    if (args.cases) {
      const want = String(args.cases).split(",").map((x) => x.trim());
      chatCases = chatCases.filter((c) => want.some((w) => c.id.startsWith(w)));
    }
    chatDefaultPage = cfg.default_page ?? 2;
    chatTpl = await loadTemplate(selectTruths(cfg.template)[0]);
    chatRows = await readSheet(chatTpl.sheet);
    chatCtxBase = {
      places: chatTpl.truth.places.map((p) => ({ id: p.id, label: p.anchor.replace(/\s*(:-|:|-|–)\s*$/, "").trim(), kind: p.kind })),
      staticTexts: staticTextsFromRendered(chatTpl.a.rendered),
      headers: chatRows.headers,
      sampleRows: chatRows.rows.slice(0, 3),
      pageCount: chatRows.rows.length,
    };
  }

  // detector report
  console.log("\n== Detector ==");
  for (const t of [...tpls, ...(chatTpl && !tpls.find((x) => x.name === chatTpl!.name) ? [chatTpl] : [])]) {
    const miss = t.alignment.filter((x) => !x.candId);
    console.log(`${t.name.padEnd(28)} candidates=${t.a.candidates.length}  truth=${t.truth.places.length}  recall=${(t.recall * 100).toFixed(0)}%${miss.length ? "  MISSING: " + miss.map((m) => `${m.truthId}(${m.note})`).join(", ") : ""}`);
  }

  // build jobs
  const jobs: Job[] = [];
  const sheets = new Map<string, { headers: string[]; rows: string[][] }>();
  for (const t of tpls) if (!sheets.has(t.sheet) && existsSync(t.sheet)) sheets.set(t.sheet, await readSheet(t.sheet));

  for (const model of MODELS) {
    for (let rep = 0; rep < REPEATS; rep++) {
      for (const t of tpls) {
        if (TASKS.includes("label")) {
          const inTok = estTokens(LABEL_INSTRUCTIONS + labelPrompt(t.a.rendered, t.a.candidates)) + SCHEMA_TOK.label;
          jobs.push({
            model, task: "label", key: t.name, repeat: rep, inputTokensEst: inTok, maxOut: MAX_OUT.label,
            run: async () => {
              const r = await labelTemplate(model, t.a.rendered, t.a.candidates, { maxOutputTokens: MAX_OUT.label, reasoningMode: REASONING, reasoningLevel: LEVEL });
              const score = scoreLabels(t.truth, t.alignment, t.a.internals, r.output?.places);
              return { result: r, score, extra: { coverage: checkCoverage(r.output, t.a.candidates) } };
            },
          });
        }
        if (TASKS.includes("match")) {
          const sh = sheets.get(t.sheet);
          if (!sh) {
            console.warn(`! no spreadsheet for ${t.name} at ${t.sheet}; skipping match`);
            continue;
          }
          const exp = matchTruthPlaces(t.truth);
          const places = exp.map((e) => ({ id: e.id, label: e.label, kind: e.kind }));
          const sample = sh.rows.slice(0, 4);
          const inTok = estTokens(MATCH_INSTRUCTIONS + matchPrompt(places, sh.headers, sample)) + SCHEMA_TOK.match;
          jobs.push({
            model, task: "match", key: t.name, repeat: rep, inputTokensEst: inTok, maxOut: MAX_OUT.match,
            run: async () => {
              const r = await matchColumns(model, places, sh.headers, sample, { maxOutputTokens: MAX_OUT.match, reasoningMode: REASONING, reasoningLevel: LEVEL });
              return { result: r, score: scoreMatches(exp, r.matches), extra: { matches: r.matches } };
            },
          });
        }
      }
      if (TASKS.includes("chat") && chatCtxBase && chatTpl && chatRows) {
        const nameCol = chatTpl.truth.places.find((p) => p.id === "student_name")?.column;
        const names = typeof nameCol === "string" ? chatRows.rows.map((r) => rowValue(chatRows!.headers, r, nameCol)) : [];
        for (const c of chatCases) {
          const page = c.page ?? chatDefaultPage;
          const row = chatRows.rows[page - 1] ?? chatRows.rows[0];
          const pageValues: Record<string, string> = {};
          for (const p of chatTpl.truth.places) if (p.action === "fill" && p.column) pageValues[p.id] = rowValue(chatRows.headers, row, p.column);
          const ctx: ChatContext = { ...chatCtxBase, page, pageValues, scope: c.scope };
          const inTok = estTokens(CHAT_INSTRUCTIONS + chatPrompt(ctx, c.instruction)) + SCHEMA_TOK.chat;
          jobs.push({
            model, task: "chat", key: c.id, repeat: rep, inputTokensEst: inTok, maxOut: MAX_OUT.chat,
            run: async () => {
              const r = await planEdits(model, ctx, c.instruction, { maxOutputTokens: MAX_OUT.chat, reasoningMode: REASONING, reasoningLevel: LEVEL });
              return { result: r, score: scoreChat(c, r.plan, names), extra: { plan: r.plan } };
            },
          });
        }
      }
    }
  }

  // price order (ascending) + pricing check
  const unit = (m: string) => {
    const p = priceOf(m);
    return p ? p.input * 3000 + p.output * 2500 : Infinity;
  };
  const models = [...MODELS].sort((a, b) => unit(a) - unit(b));
  for (const m of models) if (!priceOf(m)) console.warn(`! ${m}: not in data/models.json — calls will be skipped (no budget guard possible). Try --refresh-prices.`);

  if (DRY) return dryRun(models, jobs);

  // ---------------------------------------------------------------- execute
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = join(ROOT, "results", stamp);
  mkdirSync(outDir, { recursive: true });
  const callsPath = join(outDir, "calls.jsonl");
  writeFileSync(callsPath, "");
  let spent = 0;
  let reserved = 0;
  const records: any[] = [];

  const ordered = models.flatMap((m) => jobs.filter((j) => j.model === m));
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < ordered.length) {
      const job = ordered[next++];
      const p = priceOf(job.model);
      const base = { ts: new Date().toISOString(), model: job.model, task: job.task, key: job.key, repeat: job.repeat, inputTokensEst: job.inputTokensEst };
      if (!p) {
        record({ ...base, status: "skipped", skipReason: "no pricing" });
        continue;
      }
      const worst = job.inputTokensEst * 1.3 * p.input + job.maxOut * p.output; // 1.3: estimate safety margin
      if (spent + reserved + worst > BUDGET) {
        record({ ...base, status: "skipped", skipReason: "budget", worstCaseUsd: worst, spentUsd: spent });
        continue;
      }
      reserved += worst;
      let out;
      try {
        out = await job.run();
      } catch (e: any) {
        out = { result: { ok: false, error: String(e?.message ?? e), schemaValid: false, usage: {}, latencyMs: 0, costSource: "none" } as CallResult<any> };
      }
      reserved -= worst;
      const cost = out.result.costUsd ?? (out.result.ok ? worst : 0);
      spent += cost;
      record({
        ...base,
        status: out.result.ok ? "ok" : "error",
        error: out.result.error,
        schemaValid: out.result.schemaValid,
        latencyMs: out.result.latencyMs,
        usage: out.result.usage,
        costUsd: cost,
        costSource: out.result.costUsd !== undefined ? out.result.costSource : "worst-case",
        finishReason: out.result.finishReason,
        warnings: out.result.warnings,
        gateway: out.result.gatewayMetadata,
        score: out.score,
        ...out.extra,
        output: out.result.output,
        rawText: out.result.ok ? undefined : out.result.rawText,
      });
      done++;
      process.stdout.write(`\r${done}/${ordered.length} calls  spent $${spent.toFixed(4)}   `);
    }
  }
  function record(r: any) {
    records.push(r);
    appendFileSync(callsPath, JSON.stringify(r) + "\n");
  }
  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, worker));
  console.log();

  const md = summarize(models, records, tpls, chatTpl);
  writeFileSync(join(outDir, "summary.md"), md);
  console.log(md);
  console.log(`\nwrote ${callsPath}\nwrote ${join(outDir, "summary.md")}\ntotal spent (reported/computed): $${spent.toFixed(5)}`);
}

// ---------------------------------------------------------------- dry run
function dryRun(models: string[], jobs: Job[]) {
  console.log(`\n== Dry run (no API calls) — reasoning=${REASONING}/${LEVEL}, assumed output: label ${EXPECTED_OUT.label}, match ${EXPECTED_OUT.match}, chat ${EXPECTED_OUT.chat} tokens + ${ALLOWANCE} reasoning ==`);
  const seen = new Set<string>();
  console.log("\nPrompt sizes (estimated input tokens incl. schema):");
  for (const j of jobs) {
    const k = `${j.task}:${j.key}`;
    if (seen.has(k)) continue;
    seen.add(k);
    console.log(`  ${j.task.padEnd(6)} ${j.key.padEnd(28)} ~${j.inputTokensEst}`);
  }
  console.log("\n| model | $/M in | $/M out | calls | est. input tok | projected $ | worst-case $ |");
  console.log("|---|---:|---:|---:|---:|---:|---:|");
  let tot = 0,
    totWorst = 0;
  for (const m of models) {
    const js = jobs.filter((j) => j.model === m);
    const p = priceOf(m);
    if (!p) {
      console.log(`| ${m} | ? | ? | ${js.length} | | no pricing | |`);
      continue;
    }
    const inTok = js.reduce((s, j) => s + j.inputTokensEst, 0);
    const proj = js.reduce((s, j) => s + j.inputTokensEst * p.input + (EXPECTED_OUT[j.task] + ALLOWANCE) * p.output, 0);
    const worst = js.reduce((s, j) => s + j.inputTokensEst * 1.3 * p.input + j.maxOut * p.output, 0);
    tot += proj;
    totWorst += worst;
    console.log(`| ${m} | ${(p.input * 1e6).toFixed(3)} | ${(p.output * 1e6).toFixed(3)} | ${js.length} | ${inTok} | ${proj.toFixed(4)} | ${worst.toFixed(4)} |`);
  }
  console.log(`| **total** | | | ${jobs.length} | | **${tot.toFixed(4)}** | ${totWorst.toFixed(4)} |`);
  console.log(`\nBudget ${BUDGET.toFixed(2)}: the guard skips a call when spent + its worst case would exceed it.`);
}

// ---------------------------------------------------------------- summary
const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number" && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const pct = (x: number | null) => (x === null ? "–" : `${(x * 100).toFixed(0)}%`);
const usd = (x: number | null) => (x === null ? "–" : `$${x.toFixed(5)}`);

function summarize(models: string[], recs: any[], tpls: Tpl[], chatTpl: Tpl | null): string {
  const L: string[] = [];
  L.push(`# Model eval summary`, ``, `Reasoning: ${REASONING}/${LEVEL}. Tasks: ${TASKS.join(", ")}. Repeats: ${REPEATS}. Budget: $${BUDGET}.`, ``);
  L.push(`## Detector recall (code, not model)`, ``, `| template | candidates | truth places | recall | missing |`, `|---|---:|---:|---:|---|`);
  for (const t of [...tpls, ...(chatTpl && !tpls.find((x) => x.name === chatTpl.name) ? [chatTpl] : [])])
    L.push(`| ${t.name} | ${t.a.candidates.length} | ${t.truth.places.length} | ${pct(t.recall)} | ${t.alignment.filter((a) => !a.candId).map((a) => a.truthId).join(", ")} |`);
  L.push(``, `## Per model`, ``);
  L.push(`| model | label: action acc | label acc | leave recall | false fills (must-not / other) | schema valid | match acc | chat pass | avg latency label/match/chat (s) | total cost | cost / template (label+match) | cost / chat turn | errors/skipped |`);
  L.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const m of models) {
    const r = recs.filter((x) => x.model === m);
    const lab = r.filter((x) => x.task === "label" && x.status !== "skipped");
    const mat = r.filter((x) => x.task === "match" && x.status !== "skipped");
    const cht = r.filter((x) => x.task === "chat" && x.status !== "skipped");
    const ls = lab.map((x) => x.score as LabelScore | undefined);
    const ms = mat.map((x) => x.score as MatchScore | undefined);
    const ffM = ls.reduce((s, x) => s + (x?.falseFillsMustNot ?? 0), 0);
    const ffO = ls.reduce((s, x) => s + (x?.falseFillsUnaligned ?? 0), 0);
    const valid = [...lab, ...mat, ...cht];
    const cost = r.reduce((s, x) => s + (x.costUsd ?? 0), 0);
    const nTpl = new Set([...lab, ...mat].map((x) => `${x.key}#${x.repeat}`)).size;
    const tplCost = [...lab, ...mat].reduce((s, x) => s + (x.costUsd ?? 0), 0);
    const chatCost = cht.reduce((s, x) => s + (x.costUsd ?? 0), 0);
    const lat = (xs: any[]) => (avg(xs.map((x) => x.latencyMs)) ?? NaN) / 1000;
    const fmtLat = [lab, mat, cht].map((xs) => (xs.length ? lat(xs).toFixed(1) : "–")).join(" / ");
    const errs = r.filter((x) => x.status === "error").length;
    const skipped = r.filter((x) => x.status === "skipped").length;
    L.push(
      `| ${m} | ${pct(avg(ls.map((x) => x?.actionAcc)))} | ${pct(avg(ls.map((x) => x?.labelAcc)))} | ${pct(avg(ls.map((x) => x?.leaveRecall)))} | ${lab.length ? `${ffM} / ${ffO}` : "–"} | ${valid.length ? `${valid.filter((x) => x.schemaValid).length}/${valid.length}` : "–"} | ${pct(avg(ms.map((x) => x?.acc)))} | ${cht.length ? pct(cht.filter((x) => x.score?.pass).length / cht.length) : "–"} | ${fmtLat} | ${usd(cost)} | ${nTpl ? usd(tplCost / nTpl) : "–"} | ${cht.length ? usd(chatCost / cht.length) : "–"} | ${errs}/${skipped} |`,
    );
  }
  // per template detail
  if (tpls.length) {
    L.push(``, `## Per template (label action acc · label acc · leave recall · false fills · match acc)`, ``);
    L.push(`| model | ${tpls.map((t) => t.name).join(" | ")} |`, `|---|${tpls.map(() => "---").join("|")}|`);
    for (const m of models) {
      const cells = tpls.map((t) => {
        const l = recs.filter((x) => x.model === m && x.task === "label" && x.key === t.name && x.status !== "skipped").map((x) => x.score as LabelScore);
        const mm = recs.filter((x) => x.model === m && x.task === "match" && x.key === t.name && x.status !== "skipped").map((x) => x.score as MatchScore);
        return `${pct(avg(l.map((x) => x?.actionAcc)))} · ${pct(avg(l.map((x) => x?.labelAcc)))} · ${pct(avg(l.map((x) => x?.leaveRecall)))} · ${l.length ? l.reduce((s, x) => s + (x?.falseFills ?? 0), 0) : "–"} · ${pct(avg(mm.map((x) => x?.acc)))}`;
      });
      L.push(`| ${m} | ${cells.join(" | ")} |`);
    }
  }
  // chat detail
  const chatRecs = recs.filter((x) => x.task === "chat");
  if (chatRecs.length) {
    const ids = [...new Set(chatRecs.map((x) => x.key))];
    L.push(``, `## Chat (Ask AI) — per case pass (✓/✗), type · target · fields · scope`, ``);
    L.push(`| model | pass | type acc | target acc | fields acc | scope acc | clarify/unsupported decisions |`, `|---|---:|---:|---:|---:|---:|---:|`);
    for (const m of models) {
      const cs = chatRecs.filter((x) => x.model === m && x.status !== "skipped").map((x) => x.score).filter(Boolean);
      if (!cs.length) continue;
      const rate = (f: (s: any) => boolean | null) => {
        const v = cs.map(f).filter((x) => x !== null);
        return v.length ? pct(v.filter(Boolean).length / v.length) : "–";
      };
      L.push(`| ${m} | ${rate((s) => s.pass)} | ${rate((s) => s.typeOk)} | ${rate((s) => (s.decisionCase ? null : s.targetOk))} | ${rate((s) => (s.decisionCase ? null : s.fieldsOk))} | ${rate((s) => s.scopeOk)} | ${rate((s) => (s.decisionCase ? s.typeOk : null))} |`);
    }
    L.push(``, `| case | ${models.join(" | ")} |`, `|---|${models.map(() => "---").join("|")}|`);
    for (const id of ids) {
      L.push(
        `| ${id} | ${models
          .map((m) => {
            const rs = chatRecs.filter((x) => x.model === m && x.key === id);
            return rs.map((x) => (x.status === "skipped" ? "skip" : x.score?.pass ? "✓" : `✗ ${(x.score?.got ?? []).join("+") || x.status}`)).join(" ");
          })
          .join(" | ")} |`,
      );
    }
  }
  return L.join("\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

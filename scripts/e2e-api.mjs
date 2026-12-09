// End-to-end API test against a local dev server started with DOCFIT_FAKE_AUTH=1.
// Usage: node scripts/e2e-api.mjs <baseUrl> <spreadsheet.xlsx> <template.docx>
// Optional: SAVE_DOCX=<path> saves the Word export for inspection.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { PDFDocument } = require("pdf-lib");
const JSZip = require("jszip");

const [B, SHEET, TPL] = process.argv.slice(2);
const A = "docfit_fake_user=" + encodeURIComponent("user-a|Asha Rao|asha@example.test");
const Bu = "docfit_fake_user=" + encodeURIComponent("user-b|Bela Shah|bela@example.test");
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
  if (!cond) failures++;
};

async function call(cookie, p, { method = "GET", json, body, headers = {}, redirect = "manual" } = {}) {
  const res = await fetch(B + p, {
    method,
    redirect,
    headers: { cookie, ...(json !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : null;
  return { res, status: res.status, data };
}

async function waitJob(cookie, job, label) {
  const t0 = Date.now();
  let j = job;
  while (j.status === "queued" || j.status === "running") {
    await new Promise((r) => setTimeout(r, 700));
    j = (await call(cookie, `/api/jobs/${job.id}`)).data;
    if (Date.now() - t0 > 600_000) throw new Error(`${label} timed out`);
  }
  console.log(`  ${label}: ${j.status} ${j.progress}/${j.total} in ${((Date.now() - t0) / 1000).toFixed(1)}s${j.error ? " error=" + j.error : ""}`);
  return j;
}

async function upload(cookie, pid, kind, file) {
  const bytes = readFileSync(file);
  const t = await call(cookie, `/api/projects/${pid}/uploads`, { method: "POST", json: { kind, name: path.basename(file), size: bytes.length } });
  ok(t.status < 300, `${kind}: upload ticket (${t.status})`);
  const url = t.data.uploadUrl.startsWith("http") ? t.data.uploadUrl : B + t.data.uploadUrl;
  const put = await fetch(url, { method: "PUT", headers: t.data.headers, body: bytes });
  ok(put.ok, `${kind}: PUT to presigned URL (${put.status})`);
  return t.data.fileId;
}

async function download(cookie, p) {
  const r = await call(cookie, p);
  if (r.status !== 302 && r.status !== 307) return { status: r.status };
  const loc = r.res.headers.get("location");
  const f = await fetch(loc.startsWith("http") ? loc : B + loc);
  return { status: f.status, bytes: new Uint8Array(await f.arrayBuffer()), disposition: f.headers.get("content-disposition"), type: f.headers.get("content-type") };
}

const created = await call(A, "/api/projects", { method: "POST" });
ok(created.status === 200 || created.status === 201, `create project (${created.status})`);
const pid = created.data.id;

const sheetId = await upload(A, pid, "spreadsheet", SHEET);
const sheet = await call(A, `/api/projects/${pid}/spreadsheet`, { method: "POST", json: { fileId: sheetId } });
ok(sheet.status === 200 && sheet.data.result.kind === "ok", `read spreadsheet: ${sheet.data?.result?.spreadsheet?.rows?.length} rows`);
const rows = sheet.data.result.spreadsheet.rows.length;

const tplId = await upload(A, pid, "template", TPL);
const tpl = await call(A, `/api/projects/${pid}/template`, { method: "POST", json: { fileId: tplId } });
ok(tpl.status === 200 && tpl.data.kind === "ok", `read template: ${tpl.data?.template?.places?.length} places`);

// Templates may be .docx, .doc or .pdf; anything else is refused.
const bad = await call(A, `/api/projects/${pid}/uploads`, { method: "POST", json: { kind: "template", name: "x.txt", size: 10 } });
ok(bad.status === 415, `wrong template type refused (${bad.status})`);
const big = await call(A, `/api/projects/${pid}/uploads`, { method: "POST", json: { kind: "spreadsheet", name: "x.xlsx", size: 500 * 1024 * 1024 } });
ok(big.status === 413, `too large refused (${big.status})`);

const match = await call(A, `/api/projects/${pid}/match`, { method: "POST" });
ok(match.status === 200, `match: ${match.data?.matches?.length} matches`);
const saved = await call(A, `/api/projects/${pid}/match`, { method: "PUT", json: { matches: match.data.matches } });
ok(saved.status === 200 || saved.status === 204, `save matches (${saved.status})`);

const prep = await call(A, `/api/projects/${pid}/prepare`, { method: "POST" });
ok(prep.status < 300 && !!prep.data?.job, `start prepare (${prep.status})`);
if (!prep.data?.job) {
  console.log(`\n${failures} FAILED (prepare didn't start: ${JSON.stringify(prep.data)})`);
  process.exit(1);
}
const pj = await waitJob(A, prep.data.job, "prepare");
ok(pj.status === "done" && pj.progress === rows, `prepare done for all ${rows} students`);

let review = (await call(A, `/api/projects/${pid}/review`)).data;
ok(review.documents.length === rows, `review: ${review.documents.length} documents`);
ok(Object.keys(review.pdfUrls).length === rows, `review: ${Object.keys(review.pdfUrls).length} PDFs`);
console.log(`  issues: ${review.issues.length} (${[...new Set(review.issues.map((i) => i.type))].join(", ")})`);
console.log("  issue breakdown:", JSON.stringify(Object.entries(review.issues.reduce((m,i)=>{const k=i.type+":"+i.placeId; m[k]=(m[k]||0)+1; return m;},{}))));
const first = review.documents[0];
const pdf0 = await download(A, review.pdfUrls[first.id]);
ok(pdf0.status === 200 && pdf0.bytes[0] === 0x25, `first PDF downloads (${pdf0.bytes?.length} bytes)`);
let pages = 0;
for (const d of review.documents) {
  const f = await download(A, review.pdfUrls[d.id]);
  pages += (await PDFDocument.load(f.bytes)).getPageCount();
}
ok(pages === review.documents.reduce((n, d) => n + d.pageCount, 0), `all ${rows} PDFs open; ${pages} pages, matching page counts`);

// Edit a value, then refill.
const place = Object.keys(first.values).find((k) => first.values[k]);
const edit = await call(A, `/api/projects/${pid}/review`, {
  method: "PATCH",
  json: { documents: [{ id: first.id, values: { ...first.values, [place]: "EDITED VALUE" }, styles: first.styles }] },
});
ok(edit.status < 300 && edit.data.job, `save an edit starts a refill`);
await waitJob(A, edit.data.job, "refill");
review = (await call(A, `/api/projects/${pid}/review`)).data;
ok(review.documents[0].values[place] === "EDITED VALUE", `edit persisted`);
ok(/v=2/.test(review.pdfUrls[first.id]), `edited document re-rendered (${review.pdfUrls[first.id].split("?")[1]})`);

// Suggested fixes for an overflow, then the first one applied (works without an AI key: wrap/shrink need none).
const overflow = review.issues.find((i) => i.type === "overflow");
if (overflow) {
  const sug = await call(A, `/api/projects/${pid}/fix/suggestions`, { method: "POST", json: { issueId: overflow.id } });
  ok(sug.status === 200 && Array.isArray(sug.data?.suggestions), `fix suggestions (${sug.status}): ${sug.data?.suggestions?.map((x) => x.kind).join(", ")}`);
  const chosen = sug.data?.suggestions?.[0];
  if (chosen) {
    const applied = await call(A, `/api/projects/${pid}/fix`, { method: "POST", json: { issueIds: [overflow.id], fix: chosen } });
    ok(applied.status < 300, `apply suggested fix "${chosen.kind}" (${applied.status}, job: ${!!applied.data?.job})`);
    if (applied.data?.job) {
      const fj = await waitJob(A, applied.data.job, `fix ${chosen.kind} refill`);
      ok(fj.status === "done", `suggested fix refill finished (${fj.status})`);
    }
  }
  const badFix = await call(A, `/api/projects/${pid}/fix`, { method: "POST", json: { issueIds: [overflow.id], fix: { kind: "explode" } } });
  ok(badFix.status === 400, `unknown fix kind refused (${badFix.status})`);
  review = (await call(A, `/api/projects/${pid}/review`)).data;
} else {
  console.log("  (no overflow issue: suggested fixes not checked)");
}
const missingIssue = await call(A, `/api/projects/${pid}/fix/suggestions`, { method: "POST", json: { issueId: "no-such-issue" } });
ok(missingIssue.status === 404, `suggestions for an unknown issue → ${missingIssue.status}`);

if (review.issues.length) {
  const fix = await call(A, `/api/projects/${pid}/fix`, { method: "POST", json: { issueIds: [review.issues[0].id] } });
  ok(fix.status < 300, `fix issue (${fix.status}, job: ${!!fix.data?.job})`);
  if (fix.data?.job) await waitJob(A, fix.data.job, "fix refill");
}
const ask = await call(A, `/api/projects/${pid}/ask`, { method: "POST", json: { prompt: "Make all names bold", applyTo: "all", documentIds: [] } });
ok(ask.status < 300 && ask.data.reply, `ask AI replies (${ask.data?.reply?.kind})`);
if (ask.data?.job) await waitJob(A, ask.data.job, "ask refill");

// Exports.
const columns = sheet.data.result.spreadsheet.columns;
const nameBy = columns.slice(0, 2).map((c) => c.id);
for (const format of ["pdf", "word", "zip", "print"]) {
  const e = await call(A, `/api/projects/${pid}/export`, { method: "POST", json: { format, fileName: "Class 10 hall tickets", nameBy } });
  ok(e.status < 300 && !!e.data?.job, `export ${format}: started (${e.status})`);
  if (!e.data?.job) continue;
  const j = await waitJob(A, e.data.job, `export ${format}`);
  const f = await download(A, j.downloadUrl + (format === "print" ? "?inline=1" : ""));
  if (format === "pdf" || format === "print") {
    const n = (await PDFDocument.load(f.bytes)).getPageCount();
    ok(n === pages, `export ${format}: one PDF with ${n} pages (${f.disposition})`);
  } else if (format === "zip") {
    const zip = await JSZip.loadAsync(f.bytes);
    const names = Object.keys(zip.files);
    ok(names.length === rows && names.every((n) => n.endsWith(".pdf")), `export zip: ${names.length} PDFs, e.g. ${names.slice(0, 2).join(", ")}`);
  } else {
    const zip = await JSZip.loadAsync(f.bytes);
    const xml = await zip.file("word/document.xml").async("string");
    const breaks = (xml.match(/w:type="page"/g) ?? []).length + (xml.match(/<w:type w:val="nextPage"\/>/g) ?? []).length;
    (await import("node:fs")).writeFileSync(process.env.SAVE_DOCX ?? "/dev/null", f.bytes);
    ok(breaks >= rows - 1, `export word: one .docx, ${breaks} page or section breaks (${f.bytes.length} bytes)`);
  }
  if (format === "pdf") globalThis.exportJob = j;
}

// Ownership: user B can't see or touch A's project.
const exportJob = globalThis.exportJob ?? { id: "00000000-0000-4000-8000-000000000000" }; // (pdf export failed above)
const checks = [
  ["GET", `/api/projects/${pid}`],
  ["PATCH", `/api/projects/${pid}`, { name: "hacked" }],
  ["GET", `/api/projects/${pid}/review`],
  ["PATCH", `/api/projects/${pid}/review`, { labels: {} }],
  ["POST", `/api/projects/${pid}/uploads`, { kind: "spreadsheet", name: "a.csv", size: 10 }],
  ["POST", `/api/projects/${pid}/prepare`],
  ["POST", `/api/projects/${pid}/export`, { format: "pdf" }],
  ["GET", review.pdfUrls[first.id]],
  ["GET", `/api/projects/${pid}/exports/${exportJob.id}`],
  ["GET", `/api/jobs/${exportJob.id}`],
  ["POST", `/api/jobs/${exportJob.id}/cancel`],
  ["DELETE", `/api/projects/${pid}`],
];
for (const [method, p, json] of checks) {
  const r = await call(Bu, p, { method, json });
  ok(r.status === 404, `user B ${method} ${p.replace(pid, ":id")} → ${r.status}`);
}
const bList = await call(Bu, "/api/projects");
ok(Array.isArray(bList.data) ? !bList.data.some((p) => p.id === pid) : !bList.data.projects?.some((p) => p.id === pid), `user B's list doesn't include A's project`);
const bPage = await call(Bu, `/p/${pid}/review`);
ok(bPage.status === 404 || (await bPage.res.text()).includes("NEXT_HTTP_ERROR_FALLBACK;404"), `user B opening A's project page gets not found (${bPage.status})`);
const anonPdf = await call("", review.pdfUrls[first.id]);
ok(anonPdf.status === 401, `signed-out PDF request → ${anonPdf.status}`);

// Delete.
const del = await call(A, `/api/projects/${pid}`, { method: "DELETE" });
ok(del.status === 200 || del.status === 204, `delete project (${del.status})`);
const gone = await call(A, `/api/projects/${pid}`);
ok(gone.status === 404, `deleted project is gone (${gone.status})`);
const goneFile = await download(A, review.pdfUrls[first.id]);
ok(goneFile.status === 404, `deleted project's PDFs are gone (${goneFile.status})`);

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
console.log(`project ${pid}`);
process.exit(failures ? 1 : 0);

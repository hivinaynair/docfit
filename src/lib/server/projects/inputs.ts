/**
 * Step 1–3 on the server: uploads, reading the spreadsheet and template, matching.
 */
import { and, eq } from "drizzle-orm";
import type { UploadTicket } from "@/lib/project/api-types";
import { isCfb, isEncryptedOoxml, isPdf, isZip } from "@/lib/engine/sniff";
import { extOf } from "@/lib/project/files";
import type { FileMeta, Match, MatchSource, Spreadsheet, SpreadsheetReadResult, Template, TemplateReadResult } from "@/lib/project/types";
import { config } from "../config";
import { getDb } from "../db";
import { files, matches, projects, spreadsheets, templates, type FileKind } from "../db/schema";
import { DETECTOR_VERSION, engine } from "../engine";
import type { AiUsage, TemplateAnalysis } from "@/lib/engine";
import { HttpError, type Project } from "../http";
import { convertToDocx, pdfPageImages, renderDocx } from "../render";
import type { SessionUser } from "../session";
import { getStorage } from "../storage";
import { recordAiUsage } from "../usage";
import { keys, previewKey, withPreview } from "./keys";
import { lockProject } from "./job-state";
import { loadMatches, resetDownstream } from "./state";

const TYPES: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pdf: "application/pdf",
};
const ALLOWED: Record<"spreadsheet" | "template", string[]> = { spreadsheet: ["xlsx", "xls", "csv"], template: ["docx", "doc", "pdf"] };

/** Validate the declared file before signing an upload URL for it. */
export async function createUpload(
  project: Project,
  user: SessionUser,
  body: { kind?: string; name?: string; size?: number }
): Promise<UploadTicket> {
  const kind = body.kind;
  if (kind !== "spreadsheet" && kind !== "template") throw new HttpError(400, "bad_kind");
  const name = String(body.name ?? "").slice(0, 200).trim();
  const size = Number(body.size);
  const ext = extOf(name);
  if (!name || !ALLOWED[kind].includes(ext)) throw new HttpError(415, "wrong_type", `Only ${ALLOWED[kind].join(", ")} files are accepted.`);
  if (!Number.isInteger(size) || size <= 0) throw new HttpError(400, "bad_size");
  if (size > config.maxUploadBytes) throw new HttpError(413, "too_large", "The file is too large.");
  const contentType = TYPES[ext];
  const db = getDb();
  const [row] = await db
    .insert(files)
    .values({ projectId: project.id, userId: user.id, kind, storageKey: "", name, size, ext, contentType })
    .returning({ id: files.id });
  const key = keys.upload(user.id, project.id, row.id, ext);
  await db.update(files).set({ storageKey: key }).where(eq(files.id, row.id));
  const uploadUrl = await getStorage().presignPut(key, { contentType, size });
  return { fileId: row.id, uploadUrl, headers: { "Content-Type": contentType } };
}

/** After the browser's PUT: check what actually arrived, then return its bytes. */
async function receiveUpload(project: Project, fileId: string, kind: FileKind) {
  const db = getDb();
  const [file] = await db.select().from(files).where(and(eq(files.id, fileId), eq(files.projectId, project.id), eq(files.kind, kind)));
  if (!file) throw new HttpError(404, "file_not_found");
  const storage = getStorage();
  const size = await storage.size(file.storageKey);
  if (size === null) throw new HttpError(409, "not_uploaded", "The upload didn't finish. Try again.");
  if (size !== file.size || size > config.maxUploadBytes) {
    await storage.delete([file.storageKey]);
    throw new HttpError(413, "size_mismatch", "The uploaded file isn't the size we expected.");
  }
  const bytes = await storage.get(file.storageKey);
  if (!file.uploaded) {
    // The signed upload link stays valid for a while and could replace the bytes we
    // just checked: from now on use a copy at a key no link points to.
    const kept = keys.file(project.id, file.id, file.ext);
    await storage.put(kept, bytes, file.contentType);
    await db.update(files).set({ uploaded: true, storageKey: kept }).where(eq(files.id, file.id));
    await storage.delete([file.storageKey]).catch(() => {});
    file.storageKey = kept;
    file.uploaded = true;
  }
  const meta: FileMeta = { name: file.name, size: file.size, ext: file.ext };
  return { file, bytes, meta };
}

async function dropFile(fileId: string | null | undefined) {
  if (!fileId) return;
  const db = getDb();
  const [f] = await db.select().from(files).where(eq(files.id, fileId));
  if (!f) return;
  const upload = keys.upload(f.userId, f.projectId, f.id, f.ext);
  await getStorage().delete([...new Set([f.storageKey, previewKey(f.storageKey), upload])]).catch(() => {});
  await db.delete(files).where(eq(files.id, fileId));
}

function humanizeFileName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

async function nameFromFile(project: Project, fileName: string) {
  if (project.name !== "Untitled project") return project.name;
  const name = humanizeFileName(fileName).slice(0, 120) || project.name;
  await getDb().update(projects).set({ name }).where(eq(projects.id, project.id));
  return name;
}

function checkRows(sheet: Spreadsheet) {
  if (sheet.rows.length > config.maxRows) throw new HttpError(413, "too_many_rows", `At most ${config.maxRows} students per project.`);
}

export async function readSpreadsheet(project: Project, fileId: string): Promise<{ result: SpreadsheetReadResult; projectName: string }> {
  const { file, bytes, meta } = await receiveUpload(project, fileId, "spreadsheet");
  const result = await engine.readSpreadsheet(bytes, meta);
  const db = getDb();
  if (result.kind === "problem") {
    await dropFile(file.id);
    return { result, projectName: project.name };
  }
  // Refused before anything is replaced: the spreadsheet in use and its matches stay as they are.
  if (result.kind === "ok" && result.spreadsheet.rows.length > config.maxRows) {
    await dropFile(file.id);
    checkRows(result.spreadsheet);
  }
  await resetDownstream(project, "files");
  const values =
    result.kind === "ok"
      ? { fileId: file.id, sheetId: null, headerRow: result.spreadsheet.headerRow, data: result.spreadsheet, sheets: null, suggestedSheetId: null }
      : { fileId: file.id, sheetId: null, headerRow: null, data: null, sheets: result.sheets, suggestedSheetId: result.suggestedSheetId };
  // Under the project lock: of two uploads at once, the later one sees (and removes) the earlier one's file.
  const old = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const [old] = await tx.select({ fileId: spreadsheets.fileId }).from(spreadsheets).where(eq(spreadsheets.projectId, project.id));
    await tx.insert(spreadsheets).values({ projectId: project.id, ...values }).onConflictDoUpdate({ target: spreadsheets.projectId, set: values });
    return old;
  });
  if (old && old.fileId !== file.id) await dropFile(old.fileId);
  const projectName = result.kind === "ok" ? await nameFromFile(project, meta.name) : project.name;
  return { result, projectName };
}

async function currentSheetFile(project: Project) {
  const db = getDb();
  const [row] = await db.select().from(spreadsheets).where(eq(spreadsheets.projectId, project.id));
  if (!row) throw new HttpError(409, "no_spreadsheet");
  const [file] = await db.select().from(files).where(eq(files.id, row.fileId));
  const bytes = await getStorage().get(file.storageKey);
  return { row, bytes, meta: { name: file.name, size: file.size, ext: file.ext } as FileMeta };
}

export async function pickSheet(project: Project, sheetId: string) {
  const { row, bytes, meta } = await currentSheetFile(project);
  if (!row.sheets?.some((s) => s.id === sheetId)) throw new HttpError(400, "bad_sheet");
  const data = await engine.readSheet(bytes, meta, sheetId);
  checkRows(data);
  await resetDownstream(project, "files");
  await getDb().update(spreadsheets).set({ sheetId, headerRow: data.headerRow, data }).where(eq(spreadsheets.projectId, project.id));
  return { spreadsheet: data, projectName: await nameFromFile(project, meta.name) };
}

export async function setHeaderRow(project: Project, row: number) {
  const { row: sheet, bytes, meta } = await currentSheetFile(project);
  if (!sheet.data) throw new HttpError(409, "no_sheet");
  if (!Number.isInteger(row) || row < 1 || row > 1000) throw new HttpError(400, "bad_row");
  // The sheet in use: the one picked, else the only one with data (which need not be the file's first sheet).
  const sheetId = sheet.sheetId ?? sheet.data.sheetId ?? sheet.data.sheetName;
  const data = await engine.setHeaderRow(bytes, meta, sheetId, row);
  checkRows(data);
  await resetDownstream(project, "files");
  // (the row really used: one past the end of the sheet is brought back to its last row)
  await getDb().update(spreadsheets).set({ headerRow: data.headerRow, data }).where(eq(spreadsheets.projectId, project.id));
  return data;
}

export async function removeSpreadsheet(project: Project) {
  const db = getDb();
  const [row] = await db.select({ fileId: spreadsheets.fileId }).from(spreadsheets).where(eq(spreadsheets.projectId, project.id));
  await resetDownstream(project, "files");
  await db.delete(spreadsheets).where(eq(spreadsheets.projectId, project.id));
  await dropFile(row?.fileId);
}

const DOCX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Older Word files (.doc), RTF and PDFs are turned into a .docx first and used from then on. */
function needsConversion(bytes: Uint8Array, ext: string) {
  if (isEncryptedOoxml(bytes)) return false; // a password-protected .docx: let the reader say so
  if (isZip(bytes)) return false; // a .docx saved under another name ("letter.doc"): read as it is
  return isPdf(bytes) || isCfb(bytes) || ["doc", "pdf", "rtf"].includes(ext);
}

const CHECK_BUDGET_MS = 40_000;

/**
 * The AI's second look at a freshly read template (see the engine's template/check): better names
 * are taken, places that are no blanks dropped, and what it could not settle comes back as
 * `template.check`. It only ever helps: off (DOCFIT_TEMPLATE_CHECK=0), no AI configured, too slow
 * or failed, and the template is used as it was read.
 */
async function secondLook(
  project: Project,
  user: SessionUser,
  docx: Uint8Array,
  shown: Uint8Array,
  read: { template: Template; analysis: TemplateAnalysis }
): Promise<{ template: Template; analysis: TemplateAnalysis }> {
  const aiReady = !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
  if (process.env.DOCFIT_TEMPLATE_CHECK === "0" || !aiReady || !read.template.places.length) return read;
  const look = async () => {
    const marked = await renderDocx(
      await engine.fillDocument({ templateDocx: docx, analysis: read.analysis, values: engine.checkMarkers(read.analysis), styles: {}, labels: {} })
    );
    const [original, withMarkers] = await pdfPageImages([shown, marked.pdf]);
    const { value, usage } = await engine.checkTemplate({ analysis: read.analysis, original, marked: withMarkers });
    await recordAiUsage(user.id, project.id, "checkTemplate", usage);
    return { analysis: value.analysis, template: { ...read.template, places: value.places, ...(value.check ? { check: value.check } : {}) } };
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      look(),
      new Promise<typeof read>((resolve) => {
        timer = setTimeout(() => resolve(read), CHECK_BUDGET_MS);
      }),
    ]);
  } catch (e) {
    const usage = (e as { usage?: AiUsage[] } | undefined)?.usage;
    if (usage?.length) await recordAiUsage(user.id, project.id, "checkTemplate", usage).catch(() => {});
    console.warn("template check skipped:", String((e as Error)?.message ?? e).slice(0, 300));
    return read;
  } finally {
    clearTimeout(timer);
  }
}

export async function readTemplate(project: Project, user: SessionUser, fileId: string): Promise<TemplateReadResult> {
  const upload = await receiveUpload(project, fileId, "template");
  const { file } = upload;
  let { bytes, meta } = upload;
  // A PDF is compared with itself as uploaded, so the check also sees what the conversion changed.
  const uploadedPdf = isPdf(bytes) ? bytes : null;
  if (needsConversion(bytes, meta.ext)) {
    try {
      bytes = await convertToDocx(bytes, meta.name);
    } catch (e) {
      console.error("template conversion failed", e);
      await dropFile(file.id);
      return { kind: "problem", problem: "readFailed" };
    }
    await getStorage().put(file.storageKey, bytes, DOCX_CONTENT_TYPE);
    await getDb().update(files).set({ size: bytes.length, contentType: DOCX_CONTENT_TYPE }).where(eq(files.id, file.id));
    // The file keeps its own name; the engine reads it as the .docx it now is.
    meta = { ...meta, ext: "docx" };
  } else if (isZip(bytes) && ["doc", "rtf", "pdf"].includes(meta.ext)) {
    meta = { ...meta, ext: "docx" };
  }
  // Reading renders the template once (to count pages); keep that PDF for the preview.
  let pdf: Uint8Array | null = null;
  const { value, usage } = await engine.readTemplate(bytes, meta, async (docx) => {
    const r = await renderDocx(docx);
    pdf = r.pdf;
    return r;
  });
  await recordAiUsage(user.id, project.id, "readTemplate", usage);
  if (value.result.kind !== "ok" || !value.analysis) {
    await dropFile(file.id);
    return value.result.kind === "ok" ? { kind: "problem", problem: "readFailed" } : value.result;
  }
  const shown = uploadedPdf ?? pdf;
  const checked = shown
    ? await secondLook(project, user, bytes, shown, { template: value.result.template, analysis: value.analysis })
    : { template: value.result.template, analysis: value.analysis };
  const db = getDb();
  await resetDownstream(project, "files");
  const values = { fileId: file.id, data: checked.template, analysis: checked.analysis };
  // Under the project lock, as for spreadsheets: two uploads at once leave no file behind.
  const old = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const [old] = await tx.select({ fileId: templates.fileId }).from(templates).where(eq(templates.projectId, project.id));
    await tx.insert(templates).values({ projectId: project.id, ...values }).onConflictDoUpdate({ target: templates.projectId, set: values });
    return old;
  });
  if (old && old.fileId !== file.id) await dropFile(old.fileId);
  if (pdf) await getStorage().put(previewKey(file.storageKey), pdf, "application/pdf").catch(() => {});
  return { kind: "ok", template: withPreview(project, file.id, checked.template, checked.analysis) };
}

/** Storage key of the template's PDF preview, making it first if it's missing (templates read before previews were kept). */
export async function templatePreview(project: Project): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({ storageKey: files.storageKey })
    .from(templates)
    .innerJoin(files, eq(files.id, templates.fileId))
    .where(eq(templates.projectId, project.id));
  if (!row) return null;
  const storage = getStorage();
  const key = previewKey(row.storageKey);
  if ((await storage.size(key)) === null) {
    const { pdf } = await renderDocx(await storage.get(row.storageKey));
    await storage.put(key, pdf, "application/pdf");
  }
  return key;
}

type StoredPlaces = { places?: { id: string; candidateIds?: string[] }[] };

/** Place id → its candidates, to compare two analyses for matching purposes. */
function placeShape(analysis: unknown) {
  const places = (analysis as StoredPlaces | null)?.places ?? [];
  return JSON.stringify(places.map((p) => [p.id, [...(p.candidateIds ?? [])].sort()]).sort());
}

/**
 * Templates read before the current detector rules carry an analysis the filler
 * may refuse. Reads the stored template again and keeps the new analysis. When
 * the places changed, matches and everything after them are reset (as when the
 * template is replaced) and "reset" is returned; the caller tells the user to
 * match again. A failed re-read keeps the old analysis (the fill still checks it).
 * The AI's second look runs again too, as on upload: without it the places it had dropped would
 * come back and count as a change. Of the two readings (with and without it) the one whose places
 * are the stored ones is kept, so matches are only reset when both differ.
 */
export async function refreshStaleTemplate(project: Project, user: SessionUser): Promise<"fresh" | "updated" | "reset"> {
  const db = getDb();
  const [tpl] = await db.select().from(templates).where(eq(templates.projectId, project.id));
  if (!tpl || ((tpl.analysis as { detector?: number }).detector ?? 1) >= DETECTOR_VERSION) return "fresh";
  try {
    const [file] = await db.select().from(files).where(eq(files.id, tpl.fileId));
    if (!file) return "fresh";
    const bytes = await getStorage().get(file.storageKey);
    // Stored templates are always .docx (older formats were converted on upload).
    let pdf: Uint8Array | null = null;
    const { value, usage } = await engine.readTemplate(bytes, { name: file.name, size: bytes.length, ext: "docx" }, async (docx) => {
      const r = await renderDocx(docx);
      pdf = r.pdf;
      return r;
    });
    await recordAiUsage(user.id, project.id, "rereadTemplate", usage);
    if (value.result.kind !== "ok" || !value.analysis) return "fresh";
    const plain = { template: value.result.template, analysis: value.analysis };
    const shown: Uint8Array | null = pdf;
    const checked = shown ? await secondLook(project, user, bytes, shown, plain) : plain;
    const before = placeShape(tpl.analysis);
    const kept = placeShape(checked.analysis) === before || placeShape(plain.analysis) !== before ? checked : plain;
    const same = placeShape(kept.analysis) === before;
    if (!same) await resetDownstream(project, "files");
    // Only if nobody replaced the template meanwhile.
    await db
      .update(templates)
      .set({ data: kept.template, analysis: kept.analysis })
      .where(and(eq(templates.projectId, project.id), eq(templates.fileId, tpl.fileId)));
    return same ? "updated" : "reset";
  } catch (e) {
    console.error("[template] re-reading a stale analysis failed", project.id, e);
    return "fresh";
  }
}

export async function removeTemplate(project: Project) {
  const db = getDb();
  const [row] = await db.select({ fileId: templates.fileId }).from(templates).where(eq(templates.projectId, project.id));
  await resetDownstream(project, "files");
  await db.delete(templates).where(eq(templates.projectId, project.id));
  await dropFile(row?.fileId);
}

export async function loadInputs(project: Project) {
  const db = getDb();
  const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.projectId, project.id));
  const [tpl] = await db.select().from(templates).where(eq(templates.projectId, project.id));
  if (!sheet?.data) throw new HttpError(409, "no_spreadsheet", "Add a spreadsheet first.");
  if (!tpl) throw new HttpError(409, "no_template", "Add a template first.");
  return { spreadsheet: sheet.data, template: tpl.data, analysis: tpl.analysis, templateFileId: tpl.fileId };
}

async function writeMatches(projectId: string, list: Match[]) {
  await getDb().transaction(async (tx) => {
    await tx.delete(matches).where(eq(matches.projectId, projectId));
    if (list.length)
      await tx.insert(matches).values(list.map((m, i) => ({ projectId, placeId: m.placeId, position: i, source: m.source, unsure: m.unsure })));
  });
}

export async function runMatching(project: Project, user: SessionUser): Promise<Match[]> {
  const { spreadsheet, template, analysis } = await loadInputs(project);
  const { value, usage } = await engine.matchFields(template, analysis, spreadsheet);
  await recordAiUsage(user.id, project.id, "matchFields", usage);
  await resetDownstream(project, "matches");
  await writeMatches(project.id, value);
  return value;
}

function validMatch(m: unknown, placeIds: Set<string>, columnIds: Set<string>): m is Match {
  if (!m || typeof m !== "object") return false;
  const x = m as Match;
  if (!placeIds.has(x.placeId) || typeof x.unsure !== "boolean" || !x.source) return false;
  const s = x.source;
  switch (s.kind) {
    case "column":
      return columnIds.has(s.columnId);
    case "join":
      return (
        Array.isArray(s.columnIds) &&
        s.columnIds.length >= 1 &&
        s.columnIds.length <= 20 &&
        s.columnIds.every((c) => columnIds.has(c)) &&
        (s.separator === "space" || s.separator === "comma" || s.separator === "none")
      );
    case "text":
      return typeof s.text === "string" && s.text.length <= 2000;
    case "blank":
    case "none":
      return true;
    default:
      return false;
  }
}

/** Only the fields a match has (whatever else the request carried is not stored). "Same text" of spaces alone is a blank. */
function cleanMatch(m: Match): Match {
  const s = m.source;
  const source: MatchSource =
    s.kind === "column"
      ? { kind: "column", columnId: s.columnId }
      : s.kind === "join"
        ? { kind: "join", columnIds: [...s.columnIds], separator: s.separator }
        : s.kind === "text"
          ? s.text && !s.text.trim()
            ? { kind: "blank" }
            : { kind: "text", text: s.text }
          : { kind: s.kind };
  return { placeId: m.placeId, source, unsure: m.unsure };
}

/** The user's edits on the Match step. Changing what fills a place invalidates prepared documents. */
export async function saveMatches(project: Project, list: unknown) {
  if (!Array.isArray(list)) throw new HttpError(400, "bad_matches");
  const { spreadsheet, template } = await loadInputs(project);
  const placeIds = new Set(template.places.map((p) => p.id));
  const columnIds = new Set(spreadsheet.columns.map((c) => c.id));
  if (list.length > placeIds.size || !list.every((m) => validMatch(m, placeIds, columnIds))) throw new HttpError(400, "bad_matches");
  if (new Set(list.map((m: Match) => m.placeId)).size !== list.length) throw new HttpError(400, "bad_matches");
  list = (list as Match[]).map(cleanMatch);
  const before = await loadMatches(project.id);
  const sourcesChanged =
    JSON.stringify((before ?? []).map((m) => [m.placeId, m.source])) !== JSON.stringify((list as Match[]).map((m) => [m.placeId, m.source]));
  await writeMatches(project.id, list as Match[]);
  if (sourcesChanged) await resetDownstream(project, "matches");
}

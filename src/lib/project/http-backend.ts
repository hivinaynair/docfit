/**
 * The real back-end: talks to /api/* and uploads straight to object storage
 * with presigned URLs. One instance per project (`forProject`).
 */
import type { ApiError, FixRequestBody, FixSuggestionsResponse, JobInfo, ProjectSnapshot, ReviewChange, ReviewPayload, UploadTicket } from "./api-types";
import { ExportLimitError, type CallOptions, type DocfitBackend, type ProjectSync, type ReadProgress } from "./backend";
import { resolveValue } from "./derive";
import { toFileMeta } from "./files";
import type {
  AiReply,
  ExportResult,
  FileMeta,
  Match,
  PreparedDocuments,
  ProjectSummary,
  Spreadsheet,
  SpreadsheetReadResult,
  TemplateReadResult,
} from "./types";

export class ApiCallError extends Error {
  constructor(
    public status: number,
    public body: ApiError | null
  ) {
    super(body?.message ?? `Request failed (${status})`);
    this.name = "ApiCallError";
  }
}

class AbortError extends Error {
  constructor() {
    super("Aborted");
    this.name = "AbortError";
  }
}

async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    credentials: "same-origin",
  });
  if (res.status === 401 && typeof window !== "undefined") {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops all signed-in state
    window.location.href = "/sign-in?error=expired";
  }
  if (!res.ok) throw new ApiCallError(res.status, await res.json().catch(() => null));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new AbortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new AbortError());
    });
  });
}

/** PUT to a presigned URL with upload progress. */
function putFile(ticket: UploadTicket, file: File, onProgress: (f: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", ticket.uploadUrl);
    for (const [k, v] of Object.entries(ticket.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiCallError(xhr.status, null)));
    xhr.onerror = () => reject(new ApiCallError(0, { error: "network", message: "Upload failed" }));
    signal?.addEventListener("abort", () => {
      xhr.abort();
      reject(new AbortError());
    });
    xhr.send(file);
  });
}

/**
 * Checklist progress for reads: stage 0 = uploading, then the server's work,
 * shown as stages 1..n-1 ticking along while we wait (the server is one request).
 */
function readTicker(stages: number, expectedMs: number, opts?: CallOptions<ReadProgress>) {
  let fraction = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  const report = (stage: number, f: number) => opts?.onProgress?.({ stage, fraction: f });
  return {
    upload(f: number) {
      fraction = 0.3 * f;
      report(0, fraction);
    },
    startServer() {
      const t0 = Date.now();
      timer = setInterval(() => {
        const p = 1 - Math.exp(-(Date.now() - t0) / expectedMs);
        fraction = 0.3 + 0.65 * p;
        report(Math.min(stages - 1, 1 + Math.floor(p * (stages - 1))), fraction);
      }, 200);
    },
    done() {
      if (timer) clearInterval(timer);
      report(stages - 1, 1);
    },
    stop() {
      if (timer) clearInterval(timer);
    },
  };
}

export const SAMPLE_FILES = {
  spreadsheet: { url: "/samples/Class10_Students.xlsx", name: "Class10_Students.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  template: { url: "/samples/Hall_ticket_template.docx", name: "Hall_ticket_template.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
};

/** Trigger a download without leaving the page. */
function download(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function createHttpBackend(projectId?: string): DocfitBackend {
  const base = projectId ? `/api/projects/${projectId}` : "";
  const files = new Map<string, File>();
  const fileKey = (f: FileMeta) => `${f.name}\u0000${f.size}`;
  let queue: Promise<unknown> = Promise.resolve();
  /** Saves go out one at a time, in order; calls that need the saved matches (prepare) wait their turn too. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  const need = () => {
    if (!projectId) throw new Error("This backend is not bound to a project");
    return base;
  };

  const resolveFile = (input: File | FileMeta): File => {
    if (typeof File !== "undefined" && input instanceof File) {
      files.set(fileKey(toFileMeta(input)), input);
      return input;
    }
    const f = files.get(fileKey(input as FileMeta));
    if (!f) throw new ApiCallError(400, { error: "file_gone", message: "Pick the file again." });
    return f;
  };

  async function upload(kind: "spreadsheet" | "template", file: File, onProgress: (f: number) => void, signal?: AbortSignal) {
    const ticket = await api<UploadTicket>(`${need()}/uploads`, {
      method: "POST",
      json: { kind, name: file.name, size: file.size },
      signal,
    });
    await putFile(ticket, file, onProgress, signal);
    return ticket.fileId;
  }

  async function waitForJob(job: JobInfo, onProgress?: (job: JobInfo) => void, signal?: AbortSignal): Promise<JobInfo> {
    let cur = job;
    let delay = 600;
    while (cur.status === "queued" || cur.status === "running") {
      try {
        await sleep(delay, signal);
      } catch (e) {
        void api(`/api/jobs/${job.id}/cancel`, { method: "POST" }).catch(() => {});
        throw e;
      }
      cur = await api<JobInfo>(`/api/jobs/${job.id}`, { signal });
      onProgress?.(cur);
      delay = Math.min(1500, delay + 150);
    }
    if (cur.status !== "done") throw new ApiCallError(500, { error: cur.status, message: cur.error ?? "The job didn't finish." });
    return cur;
  }

  const fetchReview = () => api<ReviewPayload>(`${need()}/review`);
  const prepared = (r: ReviewPayload): PreparedDocuments => ({ documents: r.documents, issues: r.issues, pdfUrls: r.pdfUrls });

  const sync: ProjectSync = {
    load: () => api<ProjectSnapshot>(need()),
    rename: (name) => api(need(), { method: "PATCH", json: { name } }),
    saveMatches: (matches) => serial(() => api(`${need()}/match`, { method: "PUT", json: { matches } })),
    removeSpreadsheet: () => api(`${need()}/spreadsheet`, { method: "DELETE" }),
    removeTemplate: () => api(`${need()}/template`, { method: "DELETE" }),
    saveReview: (change: ReviewChange) =>
      serial(async () => {
        // keepalive: a save sent as the page is closed still arrives (the browser allows up to 64 KB).
        const keepalive = JSON.stringify(change).length < 60_000;
        const { job } = await api<{ job: JobInfo | null }>(`${need()}/review`, { method: "PATCH", json: change, keepalive });
        if (!job) return null;
        await waitForJob(job);
        return fetchReview();
      }),
    fetchReview,
    async watchPrepare(job, opts) {
      await waitForJob(job, (j) => opts?.onProgress?.(j.progress), opts?.signal);
      return prepared(await fetchReview());
    },
    async sampleFiles() {
      const get = async (f: (typeof SAMPLE_FILES)["spreadsheet"]) => {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error("Sample missing");
        return new File([await res.blob()], f.name, { type: f.type });
      };
      const [spreadsheet, template] = await Promise.all([get(SAMPLE_FILES.spreadsheet), get(SAMPLE_FILES.template)]);
      files.set(fileKey(toFileMeta(spreadsheet)), spreadsheet);
      files.set(fileKey(toFileMeta(template)), template);
      return { spreadsheet, template };
    },
    downloadAgain(result: ExportResult) {
      if (result.downloadUrl) download(result.downloadUrl);
    },
  };

  const backend: DocfitBackend = {
    async createProject(): Promise<ProjectSummary> {
      return api<ProjectSummary>("/api/projects", { method: "POST" });
    },

    forProject: (id) => createHttpBackend(id),
    sync: projectId ? sync : undefined,
    rememberFile(file) {
      files.set(fileKey(toFileMeta(file)), file);
    },

    async readSpreadsheet(input, opts): Promise<SpreadsheetReadResult> {
      const file = resolveFile(input);
      const t = readTicker(4, 1500, opts);
      try {
        const fileId = await upload("spreadsheet", file, t.upload, opts?.signal);
        t.startServer();
        // Not abortable: the server finishes reading either way, and the store needs the
        // outcome to know which file the project holds after a cancel.
        const { result } = await api<{ result: SpreadsheetReadResult }>(`${need()}/spreadsheet`, {
          method: "POST",
          json: { fileId },
        });
        t.done();
        return result;
      } catch (e) {
        if (e instanceof ApiCallError && e.status === 413) return { kind: "problem", problem: "tooLarge" };
        if (e instanceof ApiCallError && e.status === 415) return { kind: "problem", problem: "wrongType" };
        throw e;
      } finally {
        t.stop();
      }
    },

    async readSheet(_file, sheet, opts): Promise<Spreadsheet> {
      const t = readTicker(4, 1200, opts);
      t.startServer();
      try {
        const { spreadsheet } = await api<{ spreadsheet: Spreadsheet }>(`${need()}/spreadsheet/sheet`, {
          method: "POST",
          json: { sheetId: sheet.id },
          signal: opts?.signal,
        });
        t.done();
        return spreadsheet;
      } finally {
        t.stop();
      }
    },

    async setHeaderRow(_spreadsheet, row) {
      return api<Spreadsheet>(`${need()}/spreadsheet/header-row`, { method: "POST", json: { row } });
    },

    async readTemplate(input, opts): Promise<TemplateReadResult> {
      const file = resolveFile(input);
      const t = readTicker(4, 9000, opts);
      try {
        const fileId = await upload("template", file, t.upload, opts?.signal);
        t.startServer();
        // Not abortable, as for the spreadsheet above.
        const result = await api<TemplateReadResult>(`${need()}/template`, { method: "POST", json: { fileId } });
        t.done();
        return result;
      } catch (e) {
        if (e instanceof ApiCallError && e.status === 413) return { kind: "problem", problem: "tooLarge" };
        if (e instanceof ApiCallError && e.status === 415) return { kind: "problem", problem: "wrongType" };
        throw e;
      } finally {
        t.stop();
      }
    },

    async matchFields(sheet, template, opts): Promise<Match[]> {
      const total = template.places.length;
      let done = 0;
      // The server matches in one AI call; count up slowly meanwhile, then reveal the answers.
      const timer = setInterval(() => {
        if (done < total - 1) opts?.onProgress?.({ done: ++done, preview: {} });
      }, 900);
      let matches: Match[];
      try {
        opts?.onProgress?.({ done: 0, preview: {} });
        // After any match save still on its way, so a late save can't undo what this one finds.
        ({ matches } = await serial(() => api<{ matches: Match[] }>(`${need()}/match`, { method: "POST", signal: opts?.signal })));
      } finally {
        clearInterval(timer);
      }
      const row = sheet.rows[0] ?? {};
      const preview: Record<string, string> = {};
      for (let i = 0; i < matches.length; i++) {
        preview[matches[i].placeId] = resolveValue(matches[i].source, row) || "—";
        opts?.onProgress?.({ done: Math.max(done, i + 1), preview: { ...preview } });
        await sleep(90, opts?.signal);
      }
      return matches;
    },

    async prepareDocuments(_input, opts) {
      // A match changed just before "Continue" must reach the server first: saved after, it would
      // reset the documents being made.
      const { job } = await serial(() => api<{ job: JobInfo }>(`${need()}/prepare`, { method: "POST", signal: opts?.signal }));
      return sync.watchPrepare(job, opts);
    },

    async suggestFixes(issue, _current, opts) {
      const { suggestions } = await api<FixSuggestionsResponse>(`${need()}/fix/suggestions`, {
        method: "POST",
        json: { issueId: issue.id },
        signal: opts?.signal,
      });
      return suggestions;
    },

    // In turn with the saves: edits made before the fix reach the server first, and the fix's
    // copy of the documents is read before any edit made while it runs is saved.
    fixIssues: (issues, current, opts) =>
      serial(async () => {
        const { job } = await api<{ job: JobInfo | null }>(`${need()}/fix`, {
          method: "POST",
          json: { issueIds: issues.map((i) => i.id), fix: opts?.fix } satisfies FixRequestBody,
          signal: opts?.signal,
        });
        if (!job) return current;
        await waitForJob(job, undefined, opts?.signal);
        return prepared(await fetchReview());
      }),

    async askAi(prompt, context, opts): Promise<AiReply> {
      const { reply, job } = await api<{ reply: AiReply; job: JobInfo | null }>(`${need()}/ask`, {
        method: "POST",
        json: { prompt, applyTo: context.applyTo, documentIds: context.documentIds ?? [] },
        signal: opts?.signal,
      });
      if (job) await waitForJob(job, undefined, opts?.signal);
      return reply;
    },

    async exportDocuments(request, opts): Promise<ExportResult> {
      // Open the print tab now, while we're still inside the click, so it isn't blocked.
      const tab = request.format === "print" && typeof window !== "undefined" ? window.open("", "_blank") : null;
      if (tab) tab.document.title = "Preparing documents…";
      try {
        let job: JobInfo;
        try {
          ({ job } = await api<{ job: JobInfo }>(`${need()}/export`, { method: "POST", json: request, signal: opts?.signal }));
        } catch (e) {
          if (e instanceof ApiCallError && e.status === 402) throw new ExportLimitError(e.body?.limit ?? 0);
          throw e;
        }
        opts?.onProgress?.(5);
        const done = await waitForJob(job, (j) => opts?.onProgress?.(Math.round(5 + (90 * j.progress) / Math.max(1, j.total))), opts?.signal);
        opts?.onProgress?.(100);
        const url = new URL(done.downloadUrl!, window.location.origin).href;
        if (request.format === "print") {
          if (tab) tab.location.href = `${url}?inline=1`;
          else window.open(`${url}?inline=1`, "_blank");
          return { fileName: done.fileName ?? request.fileName, downloadUrl: `${url}?inline=1`, printed: true };
        }
        download(url);
        return { fileName: done.fileName ?? request.fileName, downloadUrl: url };
      } catch (e) {
        tab?.close();
        throw e;
      }
    },
  };
  return backend;
}

/** The default app backend (not yet bound to a project). */
export const httpBackend = createHttpBackend();

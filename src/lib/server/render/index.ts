/**
 * `RenderDocx` for the engine contract (.docx → PDF plus page count), and a
 * batch variant used by the document jobs.
 *
 * - Production: the Modal render service in `render-service/` (RENDER_URL).
 *   One HTTP call converts a whole batch with one LibreOffice run. The call
 *   carries this deployment's Vercel OIDC token; the service checks it against
 *   Vercel's public keys, so there is no shared password.
 * - Development (RENDER_URL unset): the local `soffice`, also one run per batch.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getVercelOidcToken } from "@vercel/oidc";
import { PDFDocument } from "pdf-lib";
import type { RenderDocx } from "@/lib/engine/contract";

export interface RenderedPdf {
  pdf: Uint8Array;
  pageCount: number;
}

export type RenderDocxBatch = (docs: Uint8Array[]) => Promise<RenderedPdf[]>;

export async function countPdfPages(pdf: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false });
  return doc.getPageCount();
}

/** Small in-process limiter so parallel steps don't start dozens of converters at once. */
function limiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    while (active >= max) await new Promise<void>((r) => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function modalRenderer(url: string): RenderDocxBatch {
  const limit = limiter(Number(process.env.RENDER_CONCURRENCY) || 4);
  return (docs) =>
    limit(async () => {
      // Short-lived and per request: fetch it for every call, never cache it.
      const token = await getVercelOidcToken();
      const form = new FormData();
      docs.forEach((d, i) => form.append("files", new Blob([d as BlobPart], { type: DOCX_TYPE }), `doc${i}.docx`));
      const res = await fetch(url, {
        method: "POST",
        body: form,
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(290_000),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        throw new Error(`Render service failed (${res.status}): ${detail}`);
      }
      const body = (await res.json()) as { results: { pdf: string; pageCount: number }[] };
      if (body.results?.length !== docs.length) throw new Error("Render service returned the wrong number of PDFs");
      return body.results.map((r) => ({ pdf: new Uint8Array(Buffer.from(r.pdf, "base64")), pageCount: r.pageCount }));
    });
}

function sofficeRenderer(bin: string): RenderDocxBatch {
  const limit = limiter(Number(process.env.SOFFICE_CONCURRENCY) || 3);
  return (docs) =>
    limit(async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "docfit-render-"));
      try {
        const out = path.join(dir, "out");
        await mkdir(out);
        const inputs = await Promise.all(
          docs.map(async (d, i) => {
            const p = path.join(dir, `doc${String(i).padStart(4, "0")}.docx`);
            await writeFile(p, d);
            return p;
          })
        );
        // A private profile per call lets several converters run side by side.
        const profile = `file://${path.join(dir, `profile-${randomUUID()}`)}`;
        await new Promise<void>((resolve, reject) => {
          const p = spawn(
            bin,
            [`-env:UserInstallation=${profile}`, "--headless", "--norestore", "--nolockcheck", "--convert-to", "pdf", "--outdir", out, ...inputs],
            { stdio: ["ignore", "ignore", "pipe"] }
          );
          let err = "";
          p.stderr.on("data", (d) => (err += d));
          const t = setTimeout(() => p.kill("SIGKILL"), 240_000);
          p.on("error", reject);
          p.on("close", (code) => {
            clearTimeout(t);
            if (code === 0) resolve();
            else reject(new Error(`soffice exited with ${code}: ${err.slice(0, 300)}`));
          });
        });
        return Promise.all(
          inputs.map(async (input) => {
            const pdf = new Uint8Array(await readFile(path.join(out, path.basename(input, ".docx") + ".pdf")));
            return { pdf, pageCount: await countPdfPages(pdf) };
          })
        );
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
}

let batchRenderer: RenderDocxBatch | null = null;

export function getBatchRenderer(): RenderDocxBatch {
  if (batchRenderer) return batchRenderer;
  const url = process.env.RENDER_URL;
  if (url) {
    batchRenderer = modalRenderer(url);
  } else {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_SOFFICE !== "1") {
      throw new Error("RENDER_URL is not set");
    }
    batchRenderer = sofficeRenderer(process.env.SOFFICE_PATH || "soffice");
  }
  return batchRenderer;
}

/** The render service refuses requests over 100 MB; a batch stays well under it. */
const MAX_BATCH_BYTES = 40 * 1024 * 1024;

/**
 * Convert many documents; large inputs are split into service-sized chunks: by count, and by size
 * (documents made from a PDF form carry a picture of every page, several MB each).
 */
export async function renderDocxBatch(docs: Uint8Array[], chunk = 25): Promise<RenderedPdf[]> {
  const out: RenderedPdf[] = [];
  let batch: Uint8Array[] = [];
  let bytes = 0;
  const flush = async () => {
    if (batch.length) out.push(...(await getBatchRenderer()(batch)));
    batch = [];
    bytes = 0;
  };
  for (const d of docs) {
    if (batch.length >= chunk || (batch.length && bytes + d.length > MAX_BATCH_BYTES)) await flush();
    batch.push(d);
    bytes += d.length;
  }
  await flush();
  return out;
}

/** The contract's single-document renderer, passed to the engine. */
export const renderDocx: RenderDocx = async (docx) => (await getBatchRenderer()([docx]))[0];

/**
 * Turn an older Word file (.doc) or a PDF into a .docx, so it can be used as a
 * template. Production: the render service (`?to=docx`). Development: the
 * same Python code run locally (needs `pip install pdf2docx` for PDFs).
 */
export async function convertToDocx(bytes: Uint8Array, name: string): Promise<Uint8Array> {
  const url = process.env.RENDER_URL;
  if (url) {
    const token = await getVercelOidcToken();
    const form = new FormData();
    form.append("files", new Blob([bytes as BlobPart]), name);
    const res = await fetch(`${url.replace(/\/$/, "")}/?to=docx`, {
      method: "POST",
      body: form,
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(290_000),
    });
    if (!res.ok) throw new Error(`Convert failed (${res.status}): ${(await res.text().catch(() => "")).slice(0, 300)}`);
    const body = (await res.json()) as { results: { docx: string }[] };
    const docx = body.results?.[0]?.docx;
    if (!docx) throw new Error("Convert returned no file");
    return new Uint8Array(Buffer.from(docx, "base64"));
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_SOFFICE !== "1") throw new Error("RENDER_URL is not set");
  const dir = await mkdtemp(path.join(tmpdir(), "docfit-todocx-"));
  try {
    const src = path.join(dir, "in.bin");
    const dst = path.join(dir, "out.docx");
    await writeFile(src, bytes);
    const script = [
      "import sys, base64",
      "sys.path.insert(0, sys.argv[1])",
      "from convert import to_docx",
      "r = to_docx(sys.argv[2], open(sys.argv[3], 'rb').read(), sys.argv[5])",
      "open(sys.argv[4], 'wb').write(base64.b64decode(r['docx']))",
    ].join("\n");
    await new Promise<void>((resolve, reject) => {
      const p = spawn(
        process.env.PYTHON || "python3",
        ["-c", script, path.join(process.cwd(), "render-service"), name, src, dst, process.env.SOFFICE_PATH || "soffice"],
        { stdio: ["ignore", "ignore", "pipe"] }
      );
      let err = "";
      p.stderr.on("data", (d) => (err += d));
      const t = setTimeout(() => p.kill("SIGKILL"), 240_000);
      p.on("error", reject);
      p.on("close", (code) => {
        clearTimeout(t);
        if (code === 0) resolve();
        else reject(new Error(`convert exited with ${code}: ${err.slice(-300)}`));
      });
    });
    return new Uint8Array(await readFile(dst));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export interface PageImage {
  data: Uint8Array;
  mediaType: string;
}

/**
 * The first pages of each PDF as pictures, for the AI's second look at a template.
 * Production: the render service (`?to=png`). Development: the same Python code
 * run locally (needs PyMuPDF, which `pip install pdf2docx` brings).
 */
export async function pdfPageImages(pdfs: Uint8Array[]): Promise<PageImage[][]> {
  type Result = { pages: string[]; types: string[] };
  const read = (results: Result[]) => {
    if (results?.length !== pdfs.length) throw new Error("Wrong number of picture sets");
    return results.map((r) => r.pages.map((p, i) => ({ data: new Uint8Array(Buffer.from(p, "base64")), mediaType: r.types[i] ?? "image/png" })));
  };
  const url = process.env.RENDER_URL;
  if (url) {
    const token = await getVercelOidcToken();
    const form = new FormData();
    pdfs.forEach((pdf, i) => form.append("files", new Blob([pdf as BlobPart], { type: "application/pdf" }), `doc${i}.pdf`));
    const res = await fetch(`${url.replace(/\/$/, "")}/?to=png`, {
      method: "POST",
      body: form,
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Pictures failed (${res.status}): ${(await res.text().catch(() => "")).slice(0, 300)}`);
    return read(((await res.json()) as { results: Result[] }).results);
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_SOFFICE !== "1") throw new Error("RENDER_URL is not set");
  const dir = await mkdtemp(path.join(tmpdir(), "docfit-png-"));
  try {
    const inputs = await Promise.all(
      pdfs.map(async (pdf, i) => {
        const p = path.join(dir, `doc${i}.pdf`);
        await writeFile(p, pdf);
        return p;
      })
    );
    const script = [
      "import sys, json",
      "sys.path.insert(0, sys.argv[1])",
      "from convert import to_images",
      "print(json.dumps(to_images([(p, open(p, 'rb').read()) for p in sys.argv[2:]])))",
    ].join("\n");
    const out = await new Promise<string>((resolve, reject) => {
      const p = spawn(process.env.PYTHON || "python3", ["-c", script, path.join(process.cwd(), "render-service"), ...inputs], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let text = "";
      let err = "";
      p.stdout.on("data", (d) => (text += d));
      p.stderr.on("data", (d) => (err += d));
      const t = setTimeout(() => p.kill("SIGKILL"), 60_000);
      p.on("error", reject);
      p.on("close", (code) => {
        clearTimeout(t);
        if (code === 0) resolve(text);
        else reject(new Error(`pictures exited with ${code}: ${err.slice(-300)}`));
      });
    });
    return read(JSON.parse(out) as Result[]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Local RenderDocx for tests only: LibreOffice `soffice --headless --convert-to pdf`.
 * (Production rendering is injected by the platform; engine code never spawns processes.)
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { RenderDocx } from "../../contract";

const run = promisify(execFile);

/** Page count of a PDF made by LibreOffice (page objects are not inside object streams there). */
export function pdfPageCount(pdf: Uint8Array): number {
  const s = Buffer.from(pdf).toString("latin1");
  return (s.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}

/** Convert several .docx files in one soffice run (much faster than one process per file). */
export async function renderMany(docs: Uint8Array[]): Promise<{ pdf: Uint8Array; pageCount: number }[]> {
  const dir = await mkdtemp(join(tmpdir(), "docfit-render-"));
  try {
    const names = docs.map((_, i) => `d${String(i).padStart(4, "0")}`);
    await Promise.all(docs.map((d, i) => writeFile(join(dir, `${names[i]}.docx`), d)));
    await run(
      "soffice",
      [`-env:UserInstallation=file://${join(dir, "profile")}`, "--headless", "--convert-to", "pdf", "--outdir", dir, ...names.map((n) => join(dir, `${n}.docx`))],
      { timeout: 600_000, maxBuffer: 16 * 1024 * 1024 },
    );
    return Promise.all(
      names.map(async (n) => {
        const pdf = new Uint8Array(await readFile(join(dir, `${n}.pdf`)));
        return { pdf, pageCount: pdfPageCount(pdf) };
      }),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const sofficeRender: RenderDocx = async (docx) => (await renderMany([docx]))[0];

/** Text of a PDF (pdftotext, test helper only). */
export async function pdfText(pdf: Uint8Array): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "docfit-pdf-"));
  try {
    await writeFile(join(dir, "a.pdf"), pdf);
    await run("pdftotext", ["-layout", join(dir, "a.pdf"), join(dir, "a.txt")]);
    return await readFile(join(dir, "a.txt"), "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

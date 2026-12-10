/**
 * Builds export files from stored documents: one merged PDF (also used for
 * print), one Word file with a page break per student, or a ZIP of PDFs.
 */
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import type { ExportFormat } from "@/lib/project/types";
import { engine } from "./engine";
import { getStorage } from "./storage";

/** Names Windows keeps for devices: a file called "CON.pdf" cannot be created there. */
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

export function safeFileName(name: string, fallback = "Docfit export") {
  // cut by character, not by code unit: half an emoji is not text (and cannot be stored)
  const chars = Array.from(
    name
      .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
  let clean = chars.slice(0, 120).join("").trim();
  while (new TextEncoder().encode(clean).length > 200) clean = Array.from(clean).slice(0, -1).join("").trim();
  // no hidden files (".name"), nothing ending in a dot or space (Windows drops those)
  clean = clean.replace(/^[.\s]+/, "").replace(/[.\s]+$/, "");
  if (RESERVED.test(clean.split(".")[0])) clean = `_${clean}`;
  return clean || fallback;
}

export async function buildExportFile(input: {
  format: ExportFormat;
  fileName: string;
  nameBy: string[];
  docs: { docxKey: string; pdfKey: string; row: Record<string, string> }[];
  onProgress: (done: number) => Promise<void>;
}): Promise<{ bytes: Uint8Array; fileName: string; contentType: string }> {
  const storage = getStorage();
  const base = safeFileName(input.fileName);
  const every = Math.max(1, Math.ceil(input.docs.length / 10));

  if (input.format === "word") {
    const docx = await Promise.all(input.docs.map((d) => storage.get(d.docxKey)));
    await input.onProgress(Math.floor(input.docs.length / 2));
    const bytes = await engine.combineDocx(docx);
    return { bytes, fileName: `${base}.docx`, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  }

  if (input.format === "zip") {
    const zip = new JSZip();
    // every name given out so far: a second "A" is "A (2)", unless a student is really called that
    const used = new Set<string>();
    const cell = (row: Record<string, string>, id: string) => (Object.hasOwn(row, id) && typeof row[id] === "string" ? row[id].trim() : "");
    for (let i = 0; i < input.docs.length; i++) {
      const d = input.docs[i];
      const stem = safeFileName(input.nameBy.map((id) => cell(d.row, id)).filter(Boolean).join(" "), `Document ${i + 1}`);
      let name = stem;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem} (${n})`;
      used.add(name.toLowerCase());
      zip.file(`${name}.pdf`, await storage.get(d.pdfKey), { compression: "STORE" });
      if ((i + 1) % every === 0) await input.onProgress(i + 1);
    }
    const bytes = await zip.generateAsync({ type: "uint8array" });
    return { bytes, fileName: `${base}.zip`, contentType: "application/zip" };
  }

  // pdf and print: one merged PDF.
  const merged = await PDFDocument.create();
  for (let i = 0; i < input.docs.length; i++) {
    const src = await PDFDocument.load(await storage.get(input.docs[i].pdfKey));
    const pages = await merged.copyPages(src, src.getPageIndices());
    for (const p of pages) merged.addPage(p);
    if ((i + 1) % every === 0) await input.onProgress(i + 1);
  }
  merged.setTitle(base);
  merged.setProducer("Docfit");
  return { bytes: await merged.save(), fileName: `${base}.pdf`, contentType: "application/pdf" };
}

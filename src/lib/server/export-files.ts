/**
 * Builds export files from stored documents: one merged PDF (also used for
 * print), one Word file with a page break per student, or a ZIP of PDFs.
 */
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import type { ExportFormat } from "@/lib/project/types";
import { engine } from "./engine";
import { getStorage } from "./storage";

export function safeFileName(name: string, fallback = "Docfit export") {
  const clean = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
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
    const used = new Map<string, number>();
    for (let i = 0; i < input.docs.length; i++) {
      const d = input.docs[i];
      const stem = safeFileName(input.nameBy.map((id) => (d.row[id] ?? "").trim()).filter(Boolean).join(" "), `Document ${i + 1}`);
      const n = (used.get(stem.toLowerCase()) ?? 0) + 1;
      used.set(stem.toLowerCase(), n);
      zip.file(`${n > 1 ? `${stem} (${n})` : stem}.pdf`, await storage.get(d.pdfKey), { compression: "STORE" });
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

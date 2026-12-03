/** Opening a .docx package and checking that it is a real, readable Word document. */
import JSZip from "jszip";
import type { TemplateProblem } from "@/lib/project/types";
import { isCfb, isEncryptedOoxml, isPdf, isZip } from "../sniff";
import { loadStyles, type DocStyles } from "./layout";

export const MAX_TEMPLATE_BYTES = 25 * 1024 * 1024;

const MAIN_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";

export interface DocxPackage {
  zip: JSZip;
  documentXml: string;
  styles: DocStyles;
}

export type OpenResult = { ok: true; pkg: DocxPackage } | { ok: false; problem: TemplateProblem; detail: string };

export async function openDocx(bytes: Uint8Array, ext?: string): Promise<OpenResult> {
  const fail = (problem: TemplateProblem, detail: string): OpenResult => ({ ok: false, problem, detail });
  if (ext !== undefined && ext.toLowerCase().replace(/^\./, "") !== "docx") return fail("wrongType", `extension .${ext}`);
  if (bytes.length > MAX_TEMPLATE_BYTES) return fail("tooLarge", `${bytes.length} bytes`);
  if (isEncryptedOoxml(bytes)) return fail("locked", "encrypted (password-protected) Office file");
  if (isCfb(bytes)) return fail("wrongType", "legacy binary Word (.doc) file");
  if (isPdf(bytes)) return fail("wrongType", "PDF");
  if (!isZip(bytes)) return fail("wrongType", "not a zip package");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (e) {
    return fail("readFailed", `zip: ${(e as Error).message}`);
  }
  const ct = await zip.file("[Content_Types].xml")?.async("string");
  const docPart = zip.file("word/document.xml");
  if (!docPart) {
    if (zip.file("xl/workbook.xml") || zip.file("ppt/presentation.xml")) return fail("wrongType", "another Office format");
    // main part under another name: find it through the content types
    return fail(ct ? "wrongType" : "readFailed", "no word/document.xml");
  }
  if (ct && !ct.includes(MAIN_DOCX)) return fail("wrongType", "not a plain .docx (template or macro-enabled document)");
  try {
    const documentXml = await docPart.async("string");
    const [stylesXml, themeXml, settingsXml] = await Promise.all([
      zip.file("word/styles.xml")?.async("string"),
      zip.file("word/theme/theme1.xml")?.async("string"),
      zip.file("word/settings.xml")?.async("string"),
    ]);
    return { ok: true, pkg: { zip, documentXml, styles: loadStyles(stylesXml, themeXml, settingsXml) } };
  } catch (e) {
    return fail("readFailed", (e as Error).message);
  }
}

/** FNV-1a 32-bit hash (hex): identifies the exact template XML the analysis was made from. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + s.length.toString(16);
}

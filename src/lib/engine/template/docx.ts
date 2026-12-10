/** Opening a .docx package and checking that it is a real, readable Word document. */
import JSZip from "jszip";
import type { TemplateProblem } from "@/lib/project/types";
import { isCfb, isEncryptedOoxml, isPdf, isZip } from "../sniff";
import { analyzeXml, EXTRA_PART_RE, type Analysis, type Internal } from "./detect";
import { loadStyles, type DocStyles } from "./layout";

export const MAX_TEMPLATE_BYTES = 25 * 1024 * 1024;
/** Inflated size caps: a small zip can expand to gigabytes (zip bomb). */
export const MAX_PART_BYTES = 64 * 1024 * 1024;
export const MAX_UNZIPPED_BYTES = 512 * 1024 * 1024;

class TooLargeError extends Error {}

/** Declared inflated size of a zip entry (JSZip keeps it from the central directory). */
const declaredSize = (f: JSZip.JSZipObject) => (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;

/** Inflate one part, stopping at `cap` bytes whatever its header claims. */
function inflateCapped(f: JSZip.JSZipObject, cap = MAX_PART_BYTES): Promise<Uint8Array> {
  if (declaredSize(f) > cap) return Promise.reject(new TooLargeError(`${f.name}: ${declaredSize(f)} bytes`));
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let n = 0;
    // internalStream is public in JSZip's docs but missing from its typings
    const s = (f as unknown as { internalStream(t: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array> }).internalStream("uint8array");
    s.on("data", (chunk: Uint8Array) => {
      n += chunk.length;
      if (n > cap) {
        s.pause();
        reject(new TooLargeError(`${f.name}: over ${cap} bytes`));
        return;
      }
      chunks.push(chunk);
    })
      .on("error", reject)
      .on("end", () => {
        const out = new Uint8Array(n);
        let o = 0;
        for (const c of chunks) {
          out.set(c, o);
          o += c.length;
        }
        resolve(out);
      })
      .resume();
  });
}

/** XML text of a part: UTF-8 or UTF-16 (by its byte order mark), BOM dropped, declared as UTF-8 since it is written back so. */
export async function readXmlPart(f: JSZip.JSZipObject): Promise<string> {
  const b = await inflateCapped(f);
  const enc = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : "utf-8";
  const xml = new TextDecoder(enc).decode(b);
  return enc === "utf-8" ? xml : xml.replace(/^(<\?xml[^>]*encoding=["'])utf-16(["'])/i, "$1UTF-8$2");
}

const MAIN_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";

export interface DocxPackage {
  zip: JSZip;
  documentXml: string;
  /** headers, footers and foot/endnotes, in name order */
  parts: { name: string; xml: string }[];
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
  const total = Object.values(zip.files).reduce((n, f) => n + declaredSize(f), 0);
  if (total > MAX_UNZIPPED_BYTES) return fail("tooLarge", `${total} bytes unzipped`);
  const ctPart = zip.file("[Content_Types].xml");
  let ct: string | undefined;
  try {
    ct = ctPart ? await readXmlPart(ctPart) : undefined;
  } catch (e) {
    return fail(e instanceof TooLargeError ? "tooLarge" : "readFailed", (e as Error).message);
  }
  const docPart = zip.file("word/document.xml");
  if (!docPart) {
    if (zip.file("xl/workbook.xml") || zip.file("ppt/presentation.xml")) return fail("wrongType", "another Office format");
    // main part under another name: find it through the content types
    return fail(ct ? "wrongType" : "readFailed", "no word/document.xml");
  }
  if (ct && !ct.includes(MAIN_DOCX)) return fail("wrongType", "not a plain .docx (template or macro-enabled document)");
  try {
    const names = Object.keys(zip.files)
      .filter((n) => EXTRA_PART_RE.test(n))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const read = ["word/document.xml", "word/styles.xml", "word/theme/theme1.xml", "word/settings.xml", ...names];
    const readTotal = read.reduce((n, name) => n + (zip.file(name) ? declaredSize(zip.file(name)!) : 0), 0);
    if (readTotal > MAX_PART_BYTES * 2) return fail("tooLarge", `${readTotal} bytes of XML`);
    const opt = (name: string) => {
      const f = zip.file(name);
      return f ? readXmlPart(f) : Promise.resolve(undefined);
    };
    const documentXml = await readXmlPart(docPart);
    const [stylesXml, themeXml, settingsXml] = await Promise.all([opt("word/styles.xml"), opt("word/theme/theme1.xml"), opt("word/settings.xml")]);
    const parts = await Promise.all(names.map(async (name) => ({ name, xml: await readXmlPart(zip.file(name)!) })));
    return { ok: true, pkg: { zip, documentXml, parts, styles: loadStyles(stylesXml, themeXml, settingsXml) } };
  } catch (e) {
    return fail(e instanceof TooLargeError ? "tooLarge" : "readFailed", (e as Error).message);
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

export interface PackageAnalysis {
  /** word/document.xml */
  main: Analysis;
  /** every analysed part, main first; `name` is the zip path */
  all: { name: string; a: Analysis }[];
  /** all candidates' internals in id order (main document first, then headers/footers/notes) */
  internals: Internal[];
  candidates: Analysis["candidates"];
  /** marked text for the AI: the document, then each header/footer/notes part that has candidates */
  rendered: string;
}

/** Find candidates in the document and its headers, footers and notes. Ids of the main document come
 *  first, so adding parts never renumbers the main document's places. A part that cannot be read is skipped. */
export function analyzePackage(pkg: DocxPackage): PackageAnalysis {
  const main = analyzeXml(pkg.documentXml);
  const all = [{ name: "word/document.xml", a: main }];
  let n = main.internals.length;
  let rendered = main.rendered;
  for (const part of pkg.parts) {
    let a: Analysis;
    try {
      a = analyzeXml(part.xml, { part: part.name, idOffset: n });
    } catch {
      continue;
    }
    if (!a.internals.length) continue;
    n += a.internals.length;
    all.push({ name: part.name, a });
    const kind = /header/.test(part.name) ? "header" : /footer/.test(part.name) ? "footer" : "notes";
    rendered += `\n[${kind}]\n${a.rendered}`;
  }
  return {
    main,
    all,
    internals: all.flatMap((x) => x.a.internals),
    candidates: all.flatMap((x) => x.a.candidates),
    rendered,
  };
}

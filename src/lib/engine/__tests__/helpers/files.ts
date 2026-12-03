/** Synthetic test files. */
import JSZip from "jszip";

/** Minimal Compound File Binary header + directory names of an encrypted OOXML package. */
export function fakeEncryptedOoxml(): Uint8Array {
  const b = new Uint8Array(4096);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  let off = 1024;
  for (const name of ["EncryptionInfo", "EncryptedPackage"]) {
    for (const ch of name) {
      b[off++] = ch.charCodeAt(0);
      b[off++] = 0;
    }
    off += 64;
  }
  return b;
}

/** A legacy binary .doc (CFB with a WordDocument stream, not encrypted). */
export function fakeLegacyDoc(): Uint8Array {
  const b = new Uint8Array(2048);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  let off = 1024;
  for (const ch of "WordDocument") {
    b[off++] = ch.charCodeAt(0);
    b[off++] = 0;
  }
  return b;
}

/** Copy of a .docx with its body (and optionally its main content type) replaced. */
export async function withBody(docx: Uint8Array, bodyXml: string, contentType?: string): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(docx);
  const xml = await zip.file("word/document.xml")!.async("string");
  const sect = xml.match(/<w:sectPr[\s\S]*<\/w:sectPr>(?=\s*<\/w:body>)/)?.[0] ?? "";
  zip.file("word/document.xml", xml.replace(/<w:body>[\s\S]*<\/w:body>/, `<w:body>${bodyXml}${sect}</w:body>`));
  if (contentType) {
    const ct = await zip.file("[Content_Types].xml")!.async("string");
    zip.file("[Content_Types].xml", ct.replace("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", contentType));
  }
  return zip.generateAsync({ type: "uint8array" });
}

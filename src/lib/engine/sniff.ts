/** File-type sniffing on raw bytes (no parsing libraries). */

export const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

export const isZip = (b: Uint8Array) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06]);
/** OLE2 / Compound File Binary: legacy .doc/.xls, and also encrypted OOXML files. */
export const isCfb = (b: Uint8Array) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
export const isPdf = (b: Uint8Array) => startsWith(b, [0x25, 0x50, 0x44, 0x46]);

/** True when a CFB container has a directory entry with this name (names are stored as UTF-16LE). */
export function cfbHasEntry(b: Uint8Array, name: string): boolean {
  const pat: number[] = [];
  for (const ch of name) pat.push(ch.charCodeAt(0) & 0xff, ch.charCodeAt(0) >> 8);
  outer: for (let i = 0; i + pat.length <= b.length; i++) {
    for (let j = 0; j < pat.length; j++) if (b[i + j] !== pat[j]) continue outer;
    return true;
  }
  return false;
}

/** Password-protected Office Open XML file: a CFB container with EncryptionInfo + EncryptedPackage streams. */
export const isEncryptedOoxml = (b: Uint8Array) => isCfb(b) && cfbHasEntry(b, "EncryptionInfo") && cfbHasEntry(b, "EncryptedPackage");

export function toU8(bytes: Uint8Array | ArrayBuffer): Uint8Array {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

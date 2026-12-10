/** Small CSV/TSV parser: UTF-8 (with or without BOM, else Windows-1252), quoted fields, auto delimiter. */

function decode(bytes: Uint8Array): string {
  let b = bytes;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  // UTF-16 saved without a BOM: every other byte of plain text is zero
  const head = b.subarray(0, 2000);
  let even = 0;
  let odd = 0;
  head.forEach((v, i) => v === 0 && (i % 2 ? odd++ : even++));
  if (odd > head.length / 4 && even < odd / 8) return new TextDecoder("utf-16le").decode(b);
  if (even > head.length / 4 && odd < even / 8) return new TextDecoder("utf-16be").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}

const DELIMITERS = [",", ";", "\t", "|"];

/**
 * The delimiter that splits the first lines into the same number of fields. Counting characters alone
 * is not enough: an address column holds more commas than a tab-separated file has tabs.
 */
function sniffDelimiter(text: string): string {
  const perLine: Record<string, number[]> = Object.fromEntries(DELIMITERS.map((d) => [d, []]));
  let now: Record<string, number> = Object.fromEntries(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  let any = false;
  let lines = 0;
  const end = () => {
    if (any) {
      for (const d of DELIMITERS) perLine[d].push(now[d]);
      lines++;
    }
    now = Object.fromEntries(DELIMITERS.map((d) => [d, 0]));
    any = false;
  };
  for (let i = 0; i < text.length && lines < 20; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) end();
    else {
      any = true;
      if (!quoted && ch in now) now[ch]++;
    }
  }
  if (lines < 20) end();
  let best = ",";
  let bestScore = [0, 0, 0];
  for (const d of DELIMITERS) {
    const ns = perLine[d];
    const freq = new Map<number, number>();
    for (const n of ns) if (n > 0) freq.set(n, (freq.get(n) ?? 0) + 1);
    if (!freq.size) continue;
    const [usual, same] = [...freq].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    // lines that agree, then: the first line (the column names) has it, then how many per line
    const score = [same, ns[0] > 0 ? 1 : 0, usual];
    const at = score.findIndex((v, i) => v !== bestScore[i]);
    if (at >= 0 && score[at] > bestScore[at]) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/** `delimiter` when the file type says it (.tsv); otherwise it is worked out from the first lines. */
export function parseCsv(bytes: Uint8Array, delimiter?: string): string[][] {
  const text = decode(bytes);
  const d = delimiter ?? sniffDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field.trim() === "") {
      quoted = true;
      field = "";
    } else if (ch === d) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  // (no spread: a very long file would overflow the call stack)
  const width = rows.reduce((w, r) => Math.max(w, r.length), 0);
  const cells = rows.map((r) => {
    const x = r.map((v) => v.replace(/[\u200b\ufeff]/g, "").replace(/^[ \t ]+|[ \t ]+$/g, ""));
    while (x.length < width) x.push("");
    return x;
  });
  while (cells.length && cells[cells.length - 1].every((v) => v === "")) cells.pop();
  return cells;
}

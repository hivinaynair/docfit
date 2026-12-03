/** Ground truth (samples/templates/*.truth.json) loading and truth -> candidate alignment.
 *  Ported from spikes/model-eval/src/score.ts. Test helper only. */
import { readFileSync } from "node:fs";
import type { Internal } from "../../template/detect";

export interface TruthPlace {
  id: string;
  anchor: string;
  existing_text: string | null;
  action: "fill" | "leave";
  kind: string;
  label_keywords: string[];
  column: string | string[] | null;
}
export interface Truth {
  template: string;
  description?: string;
  places: TruthPlace[];
  must_not_mark: string[];
}

export const loadTruth = (path: string): Truth => JSON.parse(readFileSync(path, "utf8"));

const normChars = (s: string) =>
  s
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ");
export const norm = (s: string) => normChars(s).replace(/\s+/g, " ").trim().toLowerCase();

/** whitespace-collapsed, lower-cased view of `plain` with a map back to original offsets */
function normalizedWithMap(plain: string) {
  let out = "";
  const map: number[] = [];
  let prevSpace = false;
  const src = normChars(plain);
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      if (prevSpace) continue;
      prevSpace = true;
      out += " ";
    } else {
      prevSpace = false;
      out += ch.toLowerCase();
    }
    map.push(i);
  }
  map.push(src.length);
  return { text: out, map };
}

export interface Alignment {
  truthId: string;
  candId: string | null;
  how: "existing_text" | "anchor_contains" | "anchor_next" | "none";
  note?: string;
}

const MAX_GAP = 60;

export function align(truth: Truth, plain: string, cands: Internal[]): Alignment[] {
  const { text: N, map } = normalizedWithMap(plain);
  const sorted = [...cands].sort((a, b) => a.plainStart! - b.plainStart!);
  return truth.places.map((tp) => {
    const a = norm(tp.anchor);
    const idx = N.indexOf(a);
    let note: string | undefined;
    if (idx >= 0 && N.indexOf(a, idx + 1) >= 0) note = "anchor not unique (first used)";
    const aStart = idx >= 0 ? map[idx] : -1;
    const aEnd = idx >= 0 ? map[idx + a.length - 1] + 1 : -1;
    if (tp.existing_text) {
      const want = norm(tp.existing_text);
      const hits = sorted.filter((c) => norm(c.text) === want || (want.length >= 4 && norm(c.text).includes(want)));
      if (hits.length) {
        const after = aEnd >= 0 ? hits.find((c) => c.plainStart! >= aEnd - 1) : undefined;
        return { truthId: tp.id, candId: (after ?? hits[0]).id!, how: "existing_text", note };
      }
    }
    if (idx < 0) return { truthId: tp.id, candId: null, how: "none", note: "anchor not found in document text" };
    // header-row / label-cell layouts: prefer a nearby candidate whose detector hint is this anchor
    const bare = (x: string) => norm(x).replace(/[\s:–\-.]+$/, "");
    const ab = bare(tp.anchor);
    const byHint = sorted.find((c) => c.hint && c.plainStart! >= aStart && c.plainStart! - aEnd <= 400 && (bare(c.hint) === ab || (ab.length >= 4 && bare(c.hint).endsWith(ab))));
    if (byHint && !sorted.some((c) => c.plainStart! <= aStart && c.plainEnd! >= aEnd && c.plainEnd! > c.plainStart!)) return { truthId: tp.id, candId: byHint.id!, how: "anchor_next", note };
    const containing = sorted.find((c) => c.plainStart! <= aStart && c.plainEnd! >= aEnd && c.plainEnd! > c.plainStart!);
    if (containing) return { truthId: tp.id, candId: containing.id!, how: "anchor_contains", note };
    const next = sorted.find((c) => c.plainStart! >= aEnd);
    if (next && next.plainStart! - aEnd <= MAX_GAP) return { truthId: tp.id, candId: next.id!, how: "anchor_next", note };
    return { truthId: tp.id, candId: null, how: "none", note: next ? `nearest candidate ${next.id} is ${next.plainStart! - aEnd} chars after anchor` : "no candidate after anchor" };
  });
}


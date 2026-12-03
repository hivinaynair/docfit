"use client";

/**
 * pdf.js in the browser: a small document cache, page rendering, and finding
 * where a value sits on a page from the page's text content.
 */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

type PdfJs = typeof import("pdfjs-dist");

let lib: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  lib ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    return m;
  });
  return lib;
}

const MAX_DOCS = 60;
interface Entry {
  doc: Promise<PDFDocumentProxy>;
  destroy: () => void;
}
const docs = new Map<string, Entry>();

/** Load (or reuse) a PDF. Recently used documents stay cached. */
export function loadPdf(url: string): Promise<PDFDocumentProxy> {
  const hit = docs.get(url);
  if (hit) {
    docs.delete(url);
    docs.set(url, hit);
    return hit.doc;
  }
  let destroy = () => {};
  const doc = pdfjs().then((m) => {
    const task = m.getDocument({ url });
    destroy = () => void task.destroy().catch(() => {});
    return task.promise;
  });
  doc.catch(() => docs.delete(url));
  docs.set(url, { doc, destroy: () => destroy() });
  while (docs.size > MAX_DOCS) {
    const [oldest, entry] = docs.entries().next().value as [string, Entry];
    docs.delete(oldest);
    entry.destroy();
  }
  return doc;
}

export async function loadPage(url: string, pageIndex: number): Promise<PDFPageProxy> {
  const doc = await loadPdf(url);
  return doc.getPage(Math.min(doc.numPages, Math.max(1, pageIndex + 1)));
}

/** Draw a page into a canvas at a CSS width. Returns a cancel function. */
export function drawPage(page: PDFPageProxy, canvas: HTMLCanvasElement, cssWidth: number): { done: Promise<void>; cancel: () => void } {
  const base = page.getViewport({ scale: 1 });
  const ratio = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * ratio });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const task = page.render({ canvas, viewport });
  return {
    done: task.promise.catch((e: unknown) => {
      if ((e as { name?: string })?.name !== "RenderingCancelledException") throw e;
    }),
    cancel: () => task.cancel(),
  };
}

/** A box on the page as fractions of the page's width and height (0–1). */
export interface PageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Char {
  item: number;
  offset: number;
  c: string;
}

export interface PageText {
  /** Where `value` appears; `near` (a label) picks between repeats. */
  find(value: string, near?: string): PageRect | null;
}

const fold = (s: string) => s.normalize("NFKC").toLowerCase();
const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

export async function pageText(page: PDFPageProxy): Promise<PageText> {
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1 });
  const items = content.items.filter((i): i is TextItem => "str" in i);

  // Text with all whitespace removed, remembering where each character came from.
  const chars: Char[] = [];
  items.forEach((it, item) => {
    const s = fold(it.str);
    for (let offset = 0; offset < s.length; offset++) {
      const c = s[offset];
      if (!/\s/.test(c)) chars.push({ item, offset, c });
    }
  });
  const flat = chars.map((c) => c.c).join("");

  const rectOf = (from: number, to: number): PageRect => {
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (let i = from; i <= to; i++) {
      const ch = chars[i];
      const it = items[ch.item];
      const [a, b, c, d, e, f] = it.transform as number[];
      const len = Math.max(1, it.str.length);
      const fontH = it.height || Math.hypot(c, d) || Math.hypot(a, b);
      const w = it.width || 0;
      const px1 = e + (w * ch.offset) / len;
      const px2 = e + (w * (ch.offset + 1)) / len;
      const [vx1, vy1] = viewport.convertToViewportPoint(px1, f - fontH * 0.2) as number[];
      const [vx2, vy2] = viewport.convertToViewportPoint(px2, f + fontH * 0.85) as number[];
      x1 = Math.min(x1, vx1, vx2);
      x2 = Math.max(x2, vx1, vx2);
      y1 = Math.min(y1, vy1, vy2);
      y2 = Math.max(y2, vy1, vy2);
    }
    return { x: x1 / viewport.width, y: y1 / viewport.height, w: (x2 - x1) / viewport.width, h: (y2 - y1) / viewport.height };
  };

  const occurrences = (needle: string) => {
    const n = fold(needle).replace(/\s+/g, "");
    const out: { rect: PageRect; whole: boolean }[] = [];
    if (!n) return out;
    for (let at = flat.indexOf(n); at >= 0 && out.length < 50; at = flat.indexOf(n, at + 1)) {
      const first = chars[at];
      const last = chars[at + n.length - 1];
      const before = fold(items[first.item].str)[first.offset - 1];
      const after = fold(items[last.item].str)[last.offset + 1];
      const whole = !isWordChar(before) && !isWordChar(after);
      out.push({ rect: rectOf(at, at + n.length - 1), whole });
    }
    return out;
  };

  return {
    find(value, near) {
      const found = occurrences(value);
      if (!found.length) return null;
      const pool = found.some((f) => f.whole) ? found.filter((f) => f.whole) : found;
      if (pool.length === 1 || !near) return pool[0].rect;
      const anchor = occurrences(near.replace(/[:：]\s*$/, ""))[0]?.rect;
      if (!anchor) return pool[0].rect;
      // Values usually sit to the right of, or just below, their label.
      const score = (r: PageRect) => {
        const dx = r.x - (anchor.x + anchor.w);
        const dy = r.y + r.h / 2 - (anchor.y + anchor.h / 2);
        return Math.abs(dy) * 3 + (dx < -0.02 ? 1 + Math.abs(dx) : dx);
      };
      return pool.reduce((best, f) => (score(f.rect) < score(best.rect) ? f : best)).rect;
    },
  };
}

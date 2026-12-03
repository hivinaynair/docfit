"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFPageProxy } from "pdfjs-dist";
import { drawPage, loadPage, pageText, type PageText } from "@/lib/pdf/pdf";

/** A4 portrait, used until the real page size is known. */
export const A4_ASPECT = 297 / 210;

export interface LoadedPage {
  page: PDFPageProxy | null;
  text: PageText | null;
  /** Height ÷ width. */
  aspect: number;
  failed: boolean;
}

/** Load one page of a rendered document and its text positions. */
export function usePdfPage(url: string | undefined, pageIndex: number): LoadedPage {
  const [state, setState] = useState<LoadedPage & { key: string }>({ key: "", page: null, text: null, aspect: A4_ASPECT, failed: false });
  const key = `${url}#${pageIndex}`;
  useEffect(() => {
    if (!url) return;
    let live = true;
    loadPage(url, pageIndex)
      .then(async (page) => {
        const vp = page.getViewport({ scale: 1 });
        const text = await pageText(page);
        if (live) setState({ key, page, text, aspect: vp.height / vp.width, failed: false });
      })
      .catch(() => {
        if (live) setState((s) => ({ ...s, key, page: null, text: null, failed: true }));
      });
    return () => {
      live = false;
    };
  }, [url, pageIndex, key]);
  // Keep showing the previous page while the next one loads, so edits don't flash.
  return state.key === key || state.page ? state : { page: null, text: null, aspect: A4_ASPECT, failed: false };
}

/** The rendered page at a CSS width. */
export function PdfCanvas({ page, width, label }: { page: PDFPageProxy; width: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || width <= 0) return;
    // Draw off-screen, then swap, so the old page stays visible meanwhile.
    const off = document.createElement("canvas");
    const task = drawPage(page, off, width);
    task.done
      .then(() => {
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
      })
      .catch(() => {});
    return task.cancel;
  }, [page, width]);
  return <canvas ref={ref} role="img" aria-label={label} className="block size-full" />;
}

const thumbs = new Map<string, string>();

/** Small page image for the pages list; rendered when scrolled into view and cached. */
export function PdfThumb({ url, pageIndex, label }: { url: string; pageIndex: number; label: string }) {
  const key = `${url}#${pageIndex}`;
  const [src, setSrc] = useState(() => thumbs.get(key) ?? null);
  const ref = useRef<HTMLSpanElement>(null);
  const shown = thumbs.get(key) ?? src;

  useEffect(() => {
    if (thumbs.has(key)) return;
    const el = ref.current;
    if (!el) return;
    let live = true;
    let started = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || started) return;
        started = true;
        io.disconnect();
        void loadPage(url, pageIndex)
          .then(async (page) => {
            const canvas = document.createElement("canvas");
            await drawPage(page, canvas, 200).done;
            const data = canvas.toDataURL("image/png");
            thumbs.set(key, data);
            if (thumbs.size > 400) thumbs.delete(thumbs.keys().next().value as string);
            if (live) setSrc(data);
          })
          .catch(() => {});
      },
      { rootMargin: "300px 0px" }
    );
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [key, url, pageIndex]);

  return (
    <span ref={ref} className="block size-full">
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown} alt={label} className="block size-full object-contain" />
      ) : (
        <span aria-hidden className="block size-full animate-pulse bg-cloud" />
      )}
    </span>
  );
}

"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PdfCanvas, usePdfPage } from "@/components/document/pdf-page";
import { IconButton } from "@/components/ui/button";
import type { Place } from "@/lib/project/types";


/**
 * The uploaded template itself (rendered to PDF on the server), with the
 * labels of the places to fill marked where they can be found on the page.
 */
export function TemplatePreview({
  url,
  places,
  pageCount,
  width: WIDTH = 306,
}: {
  url: string;
  places: Place[];
  pageCount: number;
  width?: number;
}) {
  const [index, setIndex] = useState(0);
  const { page, text, aspect, failed } = usePdfPage(url, index);
  const height = WIDTH * aspect;

  const marks = useMemo(() => {
    if (!text) return [];
    return places.flatMap((p) => {
      const r = text.find(p.label.replace(/[:：]\s*$/, ""));
      return r ? [{ id: p.id, label: p.label, r }] : [];
    });
  }, [text, places]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative overflow-hidden rounded-[4px] bg-white [box-shadow:0_10px_30px_rgba(20,33,61,.12)]"
        style={{ width: WIDTH, height }}
      >
        {page ? (
          <PdfCanvas page={page} width={WIDTH} label={`Your template, page ${index + 1}, with the places to fill marked`} />
        ) : failed ? (
          <div role="alert" className="flex size-full items-center justify-center p-6 text-center text-[13px] leading-5 text-text-2">
            We couldn&apos;t show a preview of this file. It was read fine, so you can still continue.
          </div>
        ) : (
          <div role="img" aria-label="Loading the preview of your template" className="df-skel size-full !rounded-none" />
        )}
        {page &&
          marks.map(({ id, label, r }) => (
            <span
              key={id}
              title={`Place to fill: ${label}`}
              className="absolute rounded-[3px] bg-cobalt/15 outline-[1.5px] outline-cobalt/70 outline-solid"
              style={{ left: r.x * WIDTH - 2, top: r.y * height - 2, width: r.w * WIDTH + 4, height: r.h * height + 4 }}
            />
          ))}
      </div>
      {pageCount > 1 && (
        <div className="flex items-center gap-1 text-[13px] leading-[18px] font-semibold text-text-2">
          <IconButton aria-label="Previous page" className="size-8" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <ChevronLeft size={16} strokeWidth={2} aria-hidden />
          </IconButton>
          <span className="tabular-nums">
            Page {index + 1} of {pageCount}
          </span>
          <IconButton
            aria-label="Next page"
            className="size-8"
            disabled={index >= pageCount - 1}
            onClick={() => setIndex(index + 1)}
          >
            <ChevronRight size={16} strokeWidth={2} aria-hidden />
          </IconButton>
        </div>
      )}
    </div>
  );
}

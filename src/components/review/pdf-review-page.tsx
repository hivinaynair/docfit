"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { PdfCanvas, usePdfPage } from "@/components/document/pdf-page";
import type { PageRect } from "@/lib/pdf/pdf";
import type { Place, TextStyle } from "@/lib/project/types";

const ISSUE_BOX = "pointer-events-none absolute rounded-[4px] bg-[#FFF6D6]/45 outline-[1.5px] outline-offset-1 outline-dashed outline-[#E8B923]";

/**
 * One rendered page in Review. Values found in the page's text can be clicked
 * to edit; the issue's value is highlighted when it can be found.
 */
export function PdfReviewPage({
  url,
  pageIndex,
  width,
  places,
  values,
  highlight,
  editing,
  editStyle,
  editToolbar,
  ariaLabel,
  onAnchor,
  onPlaceClick,
  onEditCommit,
  onEditCancel,
}: {
  url: string;
  pageIndex: number;
  width: number;
  places: Place[];
  values: Record<string, string>;
  highlight?: string | null;
  editing?: string | null;
  /** Formatting of the value being edited, previewed in the edit box until the page re-renders. */
  editStyle?: TextStyle;
  editToolbar?: ReactNode;
  ariaLabel: string;
  /** Where the issue sits (CSS px from the page top), or null when it can't be found. */
  onAnchor?: (y: number | null) => void;
  onPlaceClick?: (placeId: string) => void;
  onEditCommit?: (placeId: string, value: string) => void;
  onEditCancel?: () => void;
}) {
  const { page, text, aspect, failed } = usePdfPage(url, pageIndex);
  const height = width * aspect;

  const rects = useMemo(() => {
    const out = new Map<string, PageRect>();
    if (!text) return out;
    for (const p of places) {
      const v = values[p.id]?.trim();
      if (!v) continue;
      const r = text.find(v, p.label);
      if (r) out.set(p.id, r);
    }
    return out;
  }, [text, places, values]);

  const labelRect = (placeId: string) => {
    const label = places.find((p) => p.id === placeId)?.label;
    return label && text ? text.find(label) : null;
  };

  const hit = highlight ? (rects.get(highlight) ?? null) : null;
  const anchorRect = highlight ? (hit ?? labelRect(highlight)) : null;
  const anchor = anchorRect ? (anchorRect.y + anchorRect.h / 2) * height : null;
  useEffect(() => {
    if (text) onAnchor?.(anchor);
  }, [anchor, text, onAnchor]);

  const box = (r: PageRect, pad = 3) => ({
    left: r.x * width - pad,
    top: r.y * height - pad,
    width: r.w * width + pad * 2,
    height: r.h * height + pad * 2,
  });

  let editAt: { left: number; top: number; width: number } | null = null;
  if (editing) {
    const r = rects.get(editing);
    const l = r ? null : labelRect(editing);
    editAt = r
      ? { left: r.x * width - 6, top: r.y * height - 6, width: Math.max(180, r.w * width + 24) }
      : l
        ? { left: (l.x + l.w) * width + 8, top: l.y * height - 6, width: 220 }
        : { left: width * 0.1, top: height * 0.12, width: 240 };
    editAt.left = Math.max(4, Math.min(editAt.left, width - editAt.width - 4));
  }

  return (
    <div className="relative shrink-0 bg-white shadow-m" style={{ width, height }}>
      {page ? (
        <PdfCanvas page={page} width={width} label={ariaLabel} />
      ) : failed ? (
        <div role="alert" className="flex size-full items-center justify-center p-8 text-center text-[14px] leading-5 text-text-2">
          We couldn&apos;t show this page. Reload to try again.
        </div>
      ) : (
        <div aria-label={ariaLabel} role="img" className="size-full animate-pulse bg-cloud" />
      )}
      {hit && editing !== highlight && <span aria-hidden className={ISSUE_BOX} style={box(hit)} />}
      {onPlaceClick &&
        [...rects].map(([placeId, r]) =>
          placeId === editing ? null : (
            <button
              key={placeId}
              type="button"
              aria-label={`Edit ${places.find((p) => p.id === placeId)?.label ?? placeId}: ${values[placeId]}`}
              className="absolute cursor-text rounded-[3px] border-none bg-transparent p-0 outline-offset-2 hover:bg-cobalt-subtle/40 focus-visible:outline-2 focus-visible:outline-cobalt"
              style={box(r)}
              onClick={() => onPlaceClick(placeId)}
            />
          )
        )}
      {editing && editAt && (
        <div className="absolute z-[5]" style={editAt}>
          <div className="relative">
            {editToolbar}
            <EditBox
              key={editing}
              label={places.find((p) => p.id === editing)?.label ?? editing}
              value={values[editing] ?? ""}
              textStyle={editStyle}
              onCommit={(v) => onEditCommit?.(editing, v)}
              onCancel={() => onEditCancel?.()}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function EditBox({
  label,
  value,
  textStyle,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  textStyle?: TextStyle;
  onCommit: (v: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit) onCommit(ref.current?.value ?? value);
    else onCancel();
  };
  return (
    <input
      ref={ref}
      aria-label={`Edit ${label}`}
      defaultValue={value}
      className="box-border h-9 w-full rounded-md border-2 border-cobalt bg-white px-2 text-text shadow-m outline-none transition-[font-size] duration-150"
      style={{
        // Same steps the filled document uses (about 1pt each), so the box shows what the page will.
        fontSize: 14 + (textStyle?.sizeStep ?? 0) * 1.5,
        fontWeight: textStyle?.bold ? 700 : 400,
        fontStyle: textStyle?.italic ? "italic" : "normal",
        textAlign: textStyle?.align ?? "left",
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

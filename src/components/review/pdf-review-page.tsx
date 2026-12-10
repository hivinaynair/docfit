"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { PdfCanvas, usePdfPage } from "@/components/document/pdf-page";
import type { PageRect } from "@/lib/pdf/pdf";
import type { Place, TextStyle } from "@/lib/project/types";
import { EDIT_LEAVE, EDIT_TEXT, focusEditTools, inEditTools, isToolbarKey, textLook } from "./edit-tools";

/** Amber dashes around the flagged text; the fill is multiplied so the text under it stays sharp. */
const ISSUE_BOX = "pointer-events-none absolute bg-[#FDF0D8]/50 mix-blend-multiply outline-[1.5px] outline-offset-2 outline-dashed outline-[#F4B740]";
/** The issue whose card is open. */
const ISSUE_BOX_ACTIVE = "pointer-events-none absolute bg-[#FDF0D8] mix-blend-multiply outline-[1.5px] outline-offset-2 outline-dashed outline-[#F4B740]";

/** An open issue on this page. */
export interface PageIssue {
  id: string;
  placeId: string;
}

/**
 * One rendered page in Review. Values found in the page's text can be clicked
 * to edit. Every open issue on the page is highlighted where it can be found;
 * pointing at one reports it, so its card can open.
 */
export function PdfReviewPage({
  url,
  pageIndex,
  width,
  places,
  values,
  highlight,
  issues = [],
  editing,
  editStyle,
  editToolbar,
  ariaLabel,
  onAnchor,
  onIssueHover,
  onIssueOpen,
  onAspect,
  onPlaceClick,
  onEditCommit,
  onEditCancel,
  fillable,
}: {
  url: string;
  pageIndex: number;
  width: number;
  places: Place[];
  values: Record<string, string>;
  /** The place of the issue whose card is open. */
  highlight?: string | null;
  issues?: PageIssue[];
  editing?: string | null;
  /** Formatting of the value being edited, previewed in the edit box until the page re-renders. */
  editStyle?: TextStyle;
  editToolbar?: ReactNode;
  ariaLabel: string;
  /** Where the issue sits (CSS px from the page top), or null when it can't be found. */
  onAnchor?: (y: number | null) => void;
  /** Pointer or focus entered (an issue id) or left (null) an issue's highlight. */
  onIssueHover?: (issueId: string | null) => void;
  /** Clicked an issue that has no value to edit (a missing detail). */
  onIssueOpen?: (issueId: string) => void;
  /** The page's height ÷ width, once it has loaded. */
  onAspect?: (aspect: number) => void;
  onPlaceClick?: (placeId: string) => void;
  onEditCommit?: (placeId: string, value: string) => void;
  onEditCancel?: () => void;
  /** Places that should have a value (matched to a column or a text): an empty one can be typed in from its label. */
  fillable?: string[];
}) {
  const { page, text, aspect, failed } = usePdfPage(url, pageIndex);
  const height = width * aspect;
  useEffect(() => {
    if (page) onAspect?.(aspect);
  }, [page, aspect, onAspect]);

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

  const issueAt = new Map(issues.map((i) => [i.placeId, i]));
  const issueMarks: { issue: PageIssue; rect: PageRect; onLabel: boolean }[] = [];
  for (const issue of issues) {
    const value = rects.get(issue.placeId);
    const rect = value ?? labelRect(issue.placeId);
    if (rect) issueMarks.push({ issue, rect, onLabel: !value });
  }

  // Empty places with no issue (skipped, or cleared and not checked yet): their label starts an edit.
  const emptyMarks: { placeId: string; rect: PageRect }[] = [];
  for (const placeId of fillable ?? []) {
    if (values[placeId]?.trim() || issueAt.has(placeId) || placeId === editing) continue;
    const rect = labelRect(placeId);
    if (rect) emptyMarks.push({ placeId, rect });
  }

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
    <div className="relative shrink-0 rounded-xs bg-white shadow-page" style={{ width, height }}>
      {page ? (
        <PdfCanvas page={page} width={width} label={ariaLabel} />
      ) : failed ? (
        <div role="alert" className="flex size-full items-center justify-center p-8 text-center text-[14px] leading-5 text-text-2">
          We couldn&apos;t show this page. Reload to try again.
        </div>
      ) : (
        <div aria-label={ariaLabel} role="img" className="size-full animate-pulse bg-cloud" />
      )}
      {issueMarks.map(({ issue, rect }) =>
        issue.placeId === editing ? null : (
          <span
            key={issue.id}
            aria-hidden
            className={issue.placeId === highlight ? ISSUE_BOX_ACTIVE : ISSUE_BOX}
            style={box(rect, 2)}
          />
        )
      )}
      {onPlaceClick &&
        [...rects].map(([placeId, r]) => {
          if (placeId === editing) return null;
          const issue = issueAt.get(placeId);
          const hover = issue && onIssueHover ? hoverProps(issue.id, onIssueHover) : {};
          return (
            <button
              key={placeId}
              type="button"
              aria-label={`Edit ${places.find((p) => p.id === placeId)?.label ?? placeId}: ${values[placeId]}`}
              className="absolute cursor-text rounded-[3px] border-none bg-transparent p-0 outline-offset-2 hover:bg-cobalt-subtle/40 focus-visible:outline-2 focus-visible:outline-cobalt"
              style={box(r)}
              onClick={() => onPlaceClick(placeId)}
              {...hover}
            />
          );
        })}
      {/* Missing details have no value to point at: their label is the target. */}
      {issueMarks.map(({ issue, rect, onLabel }) =>
        !onLabel || issue.placeId === editing ? null : (
          <button
            key={issue.id}
            type="button"
            aria-label={`${places.find((p) => p.id === issue.placeId)?.label ?? issue.placeId}: see the problem`}
            className="absolute cursor-pointer rounded-[3px] border-none bg-transparent p-0 outline-offset-2 focus-visible:outline-2 focus-visible:outline-cobalt"
            style={box(rect)}
            onClick={() => onIssueOpen?.(issue.id)}
            {...(onIssueHover ? hoverProps(issue.id, onIssueHover) : {})}
          />
        )
      )}
      {onPlaceClick &&
        emptyMarks.map(({ placeId, rect }) => (
          <button
            key={placeId}
            type="button"
            aria-label={`Edit ${places.find((p) => p.id === placeId)?.label ?? placeId}: empty`}
            className="absolute cursor-text rounded-[3px] border-none bg-transparent p-0 outline-offset-2 hover:bg-cobalt-subtle/40 focus-visible:outline-2 focus-visible:outline-cobalt"
            style={box(rect)}
            onClick={() => onPlaceClick(placeId)}
          />
        ))}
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

const hoverProps = (id: string, report: (id: string | null) => void) => ({
  onMouseEnter: () => report(id),
  onMouseLeave: () => report(null),
  onFocus: () => report(id),
  onBlur: () => report(null),
});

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
  // Focus left the formatting toolbar for somewhere else: same as leaving the box.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    const leave = () => finishRef.current(true);
    document.addEventListener(EDIT_LEAVE, leave);
    return () => document.removeEventListener(EDIT_LEAVE, leave);
  }, []);
  return (
    <input
      ref={ref}
      aria-label={`Edit ${label}`}
      {...{ [EDIT_TEXT]: "" }}
      defaultValue={value}
      className="box-border h-9 w-full rounded-[3px] border-none bg-cobalt-subtle px-2.5 text-text outline-none transition-[font-size] duration-150"
      style={{
        boxShadow: "0 0 0 2px var(--cobalt)",
        // Same steps the filled document uses (about 1pt each), so the box shows what the page will.
        fontSize: 14 + (textStyle?.sizeStep ?? 0) * 1.5,
        fontWeight: textStyle?.bold ? 700 : 400,
        fontStyle: textStyle?.italic ? "italic" : "normal",
        ...textLook(textStyle),
        textAlign: textStyle?.align ?? "left",
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        } else if (isToolbarKey(e)) {
          e.preventDefault();
          focusEditTools();
        }
      }}
      onBlur={(e) => {
        // On to the formatting toolbar: still editing.
        if (!inEditTools(e.relatedTarget)) finish(true);
      }}
    />
  );
}

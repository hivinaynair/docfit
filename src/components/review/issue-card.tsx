"use client";

import { LoaderCircle, Pencil, Sparkles, X } from "lucide-react";
import { Button, IconButton, TextButton } from "@/components/ui/button";
import { ISSUE_TITLES, aiCanFix, issueBody } from "@/lib/project/derive";
import type { Issue, Place } from "@/lib/project/types";

/** Issue popover to the right of the page (ReviewScreen state=issues). */
export function IssueCard({
  issue,
  index,
  total,
  page,
  place,
  value,
  sameType,
  duplicatePages,
  fixing,
  style,
  ref,
  arrowTop = 22,
  onFix,
  onFixAll,
  onEdit,
  onDismiss,
  onClose,
}: {
  issue: Issue;
  index: number;
  total: number;
  /** 1-based page number. */
  page: number;
  place?: Place;
  value: string;
  /** Open issues of this type, including this one. */
  sameType: number;
  duplicatePages?: number[];
  fixing: boolean;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLDivElement>;
  /** Arrow offset from the card top; null hides it (card overlaps the page). */
  arrowTop?: number | null;
  onFix: () => void;
  onFixAll: () => void;
  onEdit: () => void;
  onDismiss: () => void;
  onClose: () => void;
}) {
  const title = ISSUE_TITLES[issue.type];
  const body = issueBody(issue, { place, value, others: sameType - 1, duplicatePages });
  const ai = aiCanFix(issue.type);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      className="absolute z-[5] box-border flex w-[280px] flex-col gap-3.5 rounded-xl border border-border bg-white p-4 shadow-l"
      style={style}
    >
      {arrowTop !== null && (
        <span
          aria-hidden
          className="absolute -left-[7px] size-3 rotate-45 border-b border-l border-border bg-white"
          style={{ top: arrowTop }}
        />
      )}
      <IconButton aria-label="Close" className="absolute top-2 right-2 size-8" onClick={onClose}>
        <X size={16} strokeWidth={2} aria-hidden />
      </IconButton>
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-2 text-[12px] leading-4 text-text-2">
          <span
            aria-hidden
            className="inline-flex size-5 items-center justify-center rounded-full bg-attention text-[11px] font-bold text-navy"
          >
            !
          </span>
          Issue {index + 1} of {total} · Page {page}
        </span>
        <strong className="text-[16px] leading-6 text-navy">{title}</strong>
        <span className="text-[14px] leading-5 text-text-2">{body}</span>
      </div>
      <div className="flex flex-col gap-2">
        {ai ? (
          <>
            <Button variant="primary" className="w-full justify-center" disabled={fixing} onClick={onFix}>
              {fixing ? (
                <LoaderCircle size={18} strokeWidth={2} className="df-spin" aria-hidden />
              ) : (
                <Sparkles size={18} strokeWidth={1.8} aria-hidden />
              )}
              {fixing ? "Fixing…" : "Fix with AI"}
            </Button>
            {sameType > 1 && (
              <Button variant="secondary" className="w-full justify-center" disabled={fixing} onClick={onFixAll}>
                Fix all {sameType} with AI
              </Button>
            )}
          </>
        ) : (
          <Button variant="primary" className="w-full justify-center" onClick={onEdit}>
            <Pencil size={18} strokeWidth={1.8} aria-hidden />
            Edit by hand
          </Button>
        )}
        <TextButton className="self-center p-1 text-[14px] text-navy" disabled={fixing} onClick={onDismiss}>
          It&apos;s fine
        </TextButton>
      </div>
    </div>
  );
}

"use client";

import { LoaderCircle, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { ISSUE_TITLES, aiCanFix, issueBody } from "@/lib/project/derive";
import type { Issue, Place } from "@/lib/project/types";
import { AlertMark } from "./icons";

/** The three stacked actions: 44px, label on the left. */
const ACTION = "h-11 w-full justify-start text-[14px] font-medium";
/** The first one: white with a cobalt ring. */
const ACTION_MAIN = `${ACTION} bg-white text-cobalt hover:bg-cobalt-subtle`;
const RING = { boxShadow: "inset 0 0 0 1.5px var(--cobalt)" };

/** Issue popover to the right of the page, pointing at the highlighted text (ReviewIssues board). */
export function IssueCard({
  issue,
  place,
  value,
  sameType,
  duplicatePages,
  fixing,
  style,
  ref,
  arrowTop = 34,
  onFix,
  onFixAll,
  onEdit,
  onDismiss,
  onClose,
}: {
  issue: Issue;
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
  // The other places get their own line below.
  const body = issueBody(issue, { place, value, others: 0, duplicatePages });
  const others = sameType - 1;
  const ai = aiCanFix(issue.type);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="absolute z-[5] box-border flex w-[280px] flex-col gap-3 rounded-2xl bg-white p-3.5"
      style={{ boxShadow: "inset 0 0 0 1px #F3D9A2, var(--shadow-l)", ...style }}
    >
      {arrowTop !== null && (
        <span
          aria-hidden
          className="absolute -left-[7px] size-3 rotate-45 bg-white"
          style={{ top: arrowTop, boxShadow: "-1px 1px 0 #F3D9A2" }}
        />
      )}
      <IconButton aria-label="Close" className="absolute top-1.5 right-1.5 size-7" onClick={onClose}>
        <X size={14} strokeWidth={2} aria-hidden />
      </IconButton>
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#FDF0D8] text-check">
          <AlertMark />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="pr-5 text-[14px] leading-5 font-semibold text-navy">{title}</strong>
          <span className="text-[14px] leading-5 font-medium text-text-2">{body}</span>
        </div>
      </div>
      {others > 0 && (
        <span className="text-[14px] leading-5 text-text-muted">
          {`Same issue in ${others} other ${others === 1 ? "place" : "places"}.`}
        </span>
      )}
      <div className="flex flex-col gap-2">
        {ai ? (
          <>
            <Button variant="secondary" className={ACTION_MAIN} style={RING} disabled={fixing} onClick={onFix}>
              {fixing && <LoaderCircle size={16} strokeWidth={2} className="df-spin" aria-hidden />}
              {fixing ? "Fixing…" : "Fix this one"}
            </Button>
            {sameType > 1 && (
              <Button variant="secondary" className={ACTION} disabled={fixing} onClick={onFixAll}>
                {`Fix all ${sameType} with AI`}
              </Button>
            )}
          </>
        ) : (
          <Button variant="secondary" className={ACTION_MAIN} style={RING} onClick={onEdit}>
            Edit by hand
          </Button>
        )}
        <Button variant="ghost" className={ACTION} disabled={fixing} onClick={onDismiss}>
          It&apos;s fine
        </Button>
      </div>
    </div>
  );
}

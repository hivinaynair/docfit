"use client";

import { AArrowDown, ChevronLeft, ChevronRight, LoaderCircle, Scissors, WrapText, X, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { FIX_TITLES, ISSUE_TITLES, aiCanFix, fixDetail, issueBody } from "@/lib/project/derive";
import type { FixKind, FixSuggestion, Issue, Place } from "@/lib/project/types";
import { AlertMark } from "./icons";

const ACTION = "h-11 w-full justify-start text-[14px] font-medium";
const ACTION_MAIN = `${ACTION} bg-white text-cobalt hover:bg-cobalt-subtle`;
/** The "on all N places" label is wider than the card: it breaks before "on all" instead of being cut. */
const ACTION_WRAP = `${ACTION} h-auto min-h-11 py-2 text-left leading-5 whitespace-normal`;
const RING = { boxShadow: "inset 0 0 0 1.5px var(--cobalt)" };
const PAGER = "size-7 bg-white hover:bg-white";
const PAGER_RING = { boxShadow: "inset 0 0 0 1px var(--border-strong)" };

const FIX_ICONS: Record<FixKind, LucideIcon> = { wrap: WrapText, shrink: AArrowDown, shorten: Scissors };

/**
 * Popover beside a highlighted problem. It says what each suggested fix will do
 * before it is applied; an issue nothing can fix for you gets "Edit by hand".
 * A missing detail has nothing to suggest: the value is typed in on the page ("Type it in"), or it is
 * skipped, here or in every document it is missing from.
 */
export function IssueCard({
  issue,
  place,
  value,
  sameType,
  samePlace = 1,
  duplicatePages,
  sheetHasNone = false,
  fixes,
  fixing,
  style,
  ref,
  arrowTop = 34,
  onFix,
  onFixAll,
  onEdit,
  onDismiss,
  onDismissAll,
  onClose,
}: {
  issue: Issue;
  place?: Place;
  value: string;
  /** Open issues of this type, this one included. */
  sameType: number;
  /** Open issues of this type on this same place, this one included: one per document. */
  samePlace?: number;
  duplicatePages?: number[];
  /** A missing detail: the spreadsheet row really has nothing for it (not a value the user cleared). */
  sheetHasNone?: boolean;
  /** Suggested fixes for this issue; "loading" (or not asked for yet) while they are on the way. */
  fixes?: FixSuggestion[] | "loading";
  fixing: boolean;
  style?: React.CSSProperties;
  ref?: React.Ref<HTMLDivElement>;
  /** Where the arrow points, from the card's top; null hides it. */
  arrowTop?: number | null;
  onFix: (fix: FixSuggestion) => void;
  onFixAll: (fix: FixSuggestion) => void;
  onEdit: () => void;
  onDismiss: () => void;
  /** Skip this issue wherever the same place has it. */
  onDismissAll?: () => void;
  onClose: () => void;
}) {
  const detailId = useId();
  // Which suggestion is showing; back to the first when the card moves to another issue.
  const [shown, setShown] = useState({ id: issue.id, index: 0 });
  const [via, setVia] = useState<"one" | "all">("one");

  const title = ISSUE_TITLES[issue.type];
  const missing = issue.type === "missing";
  // Only blame the spreadsheet when its row has nothing there: the user may have cleared the value.
  const body =
    missing && !sheetHasNone
      ? `The ${place?.label.toLowerCase() ?? "detail"} is empty on this one.`
      : issueBody(issue, { place, value, others: 0, duplicatePages });
  const others = missing ? samePlace - 1 : sameType - 1;
  // Only issues a fix exists for wait for suggestions: the rest show "Edit by hand" straight away.
  const loading = aiCanFix(issue.type) && (fixes === "loading" || fixes === undefined);
  const list = Array.isArray(fixes) ? fixes : [];
  const index = list.length ? (shown.id === issue.id ? shown.index : 0) % list.length : 0;
  const fix: FixSuggestion | undefined = list[index];
  const suggested = loading || !!fix;
  const FixIcon = fix ? FIX_ICONS[fix.kind] : null;
  const step = (by: number) => setShown({ id: issue.id, index: (index + by + list.length) % list.length });

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="absolute z-[5] box-border flex w-[300px] flex-col gap-3 rounded-2xl bg-white p-3.5"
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
        <span
          aria-hidden
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#FDF0D8] text-check"
        >
          <AlertMark />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="pr-5 text-[14px] leading-5 font-semibold text-navy">{title}</strong>
          <span className="text-[14px] leading-5 font-medium text-text-2">{body}</span>
        </div>
      </div>

      {suggested ? (
        <div className="flex flex-col gap-2 rounded-lg bg-cloud p-3" data-fix-panel>
          <div className="flex h-7 items-center justify-between gap-2">
            <span className="text-[14px] leading-5 font-semibold text-navy">Suggested fix</span>
            {list.length > 1 && (
              <div className="flex items-center gap-1.5">
                <IconButton
                  aria-label="Previous suggestion"
                  className={PAGER}
                  style={PAGER_RING}
                  disabled={fixing}
                  onClick={() => step(-1)}
                >
                  <ChevronLeft size={14} strokeWidth={2} aria-hidden />
                </IconButton>
                <span className="min-w-[38px] text-center text-[13px] leading-5 font-medium text-navy tabular-nums">
                  {`${index + 1} of ${list.length}`}
                </span>
                <IconButton
                  aria-label="Next suggestion"
                  className={PAGER}
                  style={PAGER_RING}
                  disabled={fixing}
                  onClick={() => step(1)}
                >
                  <ChevronRight size={14} strokeWidth={2} aria-hidden />
                </IconButton>
              </div>
            )}
          </div>
          {/* Tall enough for the longest suggestion, so the buttons stay put while paging and loading. */}
          <div id={detailId} aria-live="polite" aria-busy={loading} className="flex min-h-[84px] flex-col gap-1">
            {fix && FixIcon ? (
              <>
                <span className="flex items-start gap-2 text-[14px] leading-5 font-medium text-navy">
                  <FixIcon size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden />
                  {FIX_TITLES[fix.kind]}
                </span>
                <span className="text-[14px] leading-5 break-words text-text-muted">{fixDetail(fix, place)}</span>
              </>
            ) : (
              <span className="flex items-center gap-2 text-[14px] leading-5 text-text-muted">
                <LoaderCircle size={16} strokeWidth={2} className="df-spin shrink-0" aria-hidden />
                Finding a fix…
              </span>
            )}
          </div>
        </div>
      ) : missing ? (
        others > 0 && (
          <div className="rounded-lg bg-cloud p-3 text-[14px] leading-5 text-text-2" data-same-issue>
            {`The same issue appears in ${others} other ${others === 1 ? "document" : "documents"}.`}
          </div>
        )
      ) : (
        others > 0 && (
          <span className="text-[14px] leading-5 text-text-muted">
            {`Same issue in ${others} other ${others === 1 ? "place" : "places"}.`}
          </span>
        )
      )}

      <div className="flex flex-col gap-2">
        {suggested ? (
          <>
            <Button
              variant="secondary"
              className={ACTION_MAIN}
              style={RING}
              aria-describedby={detailId}
              disabled={fixing || !fix}
              onClick={() => {
                if (!fix) return;
                setVia("one");
                onFix(fix);
              }}
            >
              {fixing && via === "one" && <LoaderCircle size={16} strokeWidth={2} className="df-spin" aria-hidden />}
              {fixing && via === "one" ? "Applying…" : "Apply suggested fix"}
            </Button>
            {sameType > 1 && (
              <Button
                variant="secondary"
                className={ACTION_WRAP}
                disabled={fixing || !fix}
                onClick={() => {
                  if (!fix) return;
                  setVia("all");
                  onFixAll(fix);
                }}
              >
                {fixing && via === "all" && <LoaderCircle size={16} strokeWidth={2} className="df-spin" aria-hidden />}
                {fixing && via === "all" ? (
                  "Applying…"
                ) : (
                  <span>
                    {"Apply suggested fix "}
                    <span className="whitespace-nowrap">{`on all ${sameType} places`}</span>
                  </span>
                )}
              </Button>
            )}
          </>
        ) : missing ? (
          <>
            <Button variant="secondary" className={ACTION_MAIN} style={RING} onClick={onEdit}>
              Type it in
            </Button>
            <Button variant="secondary" className={ACTION_WRAP} onClick={onDismiss}>
              Skip this one
            </Button>
            {others > 0 && onDismissAll && (
              <Button variant="secondary" className={ACTION_WRAP} onClick={onDismissAll}>
                {`Skip in all ${samePlace} documents`}
              </Button>
            )}
          </>
        ) : (
          <Button variant="secondary" className={ACTION_MAIN} style={RING} onClick={onEdit}>
            Edit by hand
          </Button>
        )}
        {!missing && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" className={`${ACTION} min-w-0 flex-1`} disabled={fixing} onClick={onDismiss}>
              Skip this issue
            </Button>
            {suggested && (
              <Button
                variant="ghost"
                className="h-11 shrink-0 text-[14px] font-medium text-text-2"
                disabled={fixing}
                onClick={onEdit}
              >
                Edit by hand
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "cn";
import { SCHOOL } from "@/lib/mock/students";
import type { TextStyle } from "@/lib/project/types";
import { EDIT_LEAVE, EDIT_TEXT, focusEditTools, inEditTools, isToolbarKey, textLook } from "@/components/review/edit-tools";

/*
 * HTML/CSS mock of the rendered hall ticket (ReviewScreen board, A4 portrait).
 * Native size 540×764 (= "80%" zoom in Review). Will be replaced by real
 * rendered pages from the back-end.
 */

export const PAGE_W = 540;
export const PAGE_H = 764;

const EXAMS = [
  ["20 Oct", "Mon", "English", "10:00 - 1:00"],
  ["22 Oct", "Wed", "Mathematics", "10:00 - 1:00"],
  ["24 Oct", "Fri", "Science", "10:00 - 1:00"],
  ["27 Oct", "Mon", "Social Studies", "10:00 - 1:00"],
  ["29 Oct", "Wed", "Marathi", "10:00 - 12:00"],
];

const DEFAULT_LABELS: Record<string, string> = {
  name: "Student name:",
  hallTicket: "Hall ticket no.:",
  roll: "Roll no.:",
  std: "Std:",
  seat: "Seat no.:",
  div: "Div:",
  dob: "Date of birth:",
  centre: "Exam centre:",
};

/** Fields shown with the place label when rendering the empty template. */
const PLACE_LABELS: Record<string, string> = {
  name: "Student name",
  hallTicket: "Hall ticket no.",
  roll: "Roll no.",
  std: "Std",
  seat: "Seat no.",
  div: "Div",
  dob: "Date of birth",
  centre: "Exam centre",
  teacher: "Class teacher",
};

export interface HallTicketProps {
  /** Filled values by place id; `null` renders the empty template with marked places. */
  values: Record<string, string> | null;
  /** Place ids the template has (template mode marks only these). */
  places?: string[];
  labels?: Record<string, string>;
  styles?: Record<string, TextStyle>;
  /** Place to highlight as an issue (yellow dashed). */
  highlight?: string | null;
  /** Place being edited by hand. */
  editing?: string | null;
  editToolbar?: ReactNode;
  onPlaceClick?: (placeId: string) => void;
  onEditCommit?: (placeId: string, value: string) => void;
  onEditCancel?: () => void;
  /** 0 = first page; 1 = the overflow page of a document that runs long. */
  pageInDoc?: number;
  /** The document takes two pages (signatures move to page 2). */
  twoPages?: boolean;
  className?: string;
  ariaLabel?: string;
}

function sizeFor(style: TextStyle | undefined, base: number) {
  return base + (style?.sizeStep ?? 0) * 2;
}

export function HallTicket(props: HallTicketProps) {
  const { values, labels = {}, styles = {}, pageInDoc = 0, twoPages, className, ariaLabel } = props;
  const label = (id: string) => (labels[id] ? `${labels[id]}:` : DEFAULT_LABELS[id]);
  const teacher = values ? values.teacher : null;
  const tableSize = sizeFor(styles.examDates, 11);

  return (
    <article
      aria-label={ariaLabel}
      className={cn(
        "box-border flex flex-col gap-3 overflow-hidden rounded-xs bg-white px-9 py-8 text-[11px] leading-4 text-navy shadow-page",
        className
      )}
      style={{ width: PAGE_W, height: PAGE_H }}
    >
      {pageInDoc === 0 ? (
        <>
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-navy text-[16px] font-bold text-[#FBD25A]"
            >
              S
            </span>
            <span className="flex flex-1 flex-col items-center text-center">
              <strong className="text-[16px] leading-[22px]">{SCHOOL.name}</strong>
              <span className="text-[9px] leading-3 text-text-2">{SCHOOL.address}</span>
            </span>
            <span className="w-11 shrink-0" />
          </div>
          <div className="bg-cobalt-subtle py-1.5 text-center text-[10px] font-bold tracking-[0.06em]">{SCHOOL.exam}</div>
          <div className="grid grid-cols-[84px_minmax(0,1fr)_78px_90px] items-baseline gap-x-1 gap-y-1.5">
            <span className="text-text-2">{label("name")}</span>
            <Value id="name" span {...props} />
            <span className="text-text-2">{label("hallTicket")}</span>
            <Value id="hallTicket" {...props} />
            <span className="text-text-2">{label("roll")}</span>
            <Value id="roll" {...props} />
            <span className="text-text-2">{label("std")}</span>
            <Value id="std" {...props} />
            <span className="text-text-2">{label("seat")}</span>
            <Value id="seat" {...props} />
            <span className="text-text-2">{label("div")}</span>
            <Value id="div" {...props} />
            <span className="text-text-2">{label("dob")}</span>
            <Value id="dob" {...props} />
            <span className="text-text-2">{label("centre")}</span>
            <Value id="centre" span nowrap={!twoPages} {...props} />
          </div>
          <table className="mt-1 w-full border-collapse" style={{ fontSize: tableSize, lineHeight: `${tableSize + 5}px` }}>
            <thead>
              <tr className="bg-cobalt-subtle text-left">
                {["Date", "Day", "Subject", "Time"].map((h) => (
                  <th key={h} className="px-1.5 py-1 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {EXAMS.map(([d, day, sub, time]) => (
                <tr key={sub} className="border-t border-border">
                  <td className="px-1.5 py-[3px]">{d}</td>
                  <td className="px-1.5 py-[3px]">{day}</td>
                  <td className="px-1.5 py-[3px] font-bold">{sub}</td>
                  <td className="px-1.5 py-[3px]">{time}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!twoPages && <Instructions />}
          {!twoPages && <Signatures teacher={teacher} templateMode={!values} />}
          {twoPages && (
            <div className="mt-auto text-right text-[9px] text-text-muted">Continued on next page</div>
          )}
        </>
      ) : (
        <>
          <div className="text-[9px] text-text-muted">
            {SCHOOL.name} · Hall ticket (continued)
          </div>
          <Instructions />
          <Signatures teacher={teacher} templateMode={!values} />
        </>
      )}
    </article>
  );
}

function Instructions() {
  return (
    <div className="rounded-sm border border-border px-3 py-2.5 text-[10px] leading-[15px] text-text-2">
      Bring this hall ticket and your school ID to every paper. Reach the centre thirty minutes before the start
      time.
    </div>
  );
}

function Signatures({ teacher, templateMode }: { teacher: string | null; templateMode: boolean }) {
  return (
    <div className="mt-auto flex justify-between text-center text-[10px] text-text-2">
      <span className="w-[130px] border-t border-dashed border-text-disabled pt-1">Student&apos;s signature</span>
      <span className="relative w-[130px] border-t border-dashed border-text-disabled pt-1">
        {templateMode ? (
          <TemplatePlace label="Class teacher" className="absolute right-0 bottom-[calc(100%+4px)] left-0" />
        ) : (
          teacher && (
            <span className="absolute right-0 bottom-[calc(100%+4px)] left-0 truncate text-[10px] font-semibold text-navy">
              {teacher}
            </span>
          )
        )}
        Class teacher
      </span>
      <span className="w-[130px] border-t border-dashed border-text-disabled pt-1">Principal</span>
    </div>
  );
}

function TemplatePlace({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={cn(
        "block truncate rounded-xs border-[1.5px] border-dashed border-cobalt bg-cobalt-subtle px-1.5 py-px text-left text-[10px] leading-[14px] font-semibold text-cobalt-deep",
        className
      )}
    >
      {label}
    </span>
  );
}

const ISSUE_STYLE: CSSProperties = {
  display: "inline-block",
  // Long text keeps running past the highlight, as it does past the page edge.
  maxWidth: "100%",
  background: "#FDF0D8",
  outline: "1.5px dashed #F4B740",
  outlineOffset: 2,
};

function Value({
  id,
  span,
  nowrap,
  values,
  places,
  styles = {},
  highlight,
  editing,
  editToolbar,
  onPlaceClick,
  onEditCommit,
  onEditCancel,
}: HallTicketProps & { id: string; span?: boolean; nowrap?: boolean }) {
  const cell = cn("relative min-w-0", span && "col-span-3", nowrap && "whitespace-nowrap");
  if (!values) {
    const marked = !places || places.includes(id);
    return (
      <div className={cell}>
        {marked ? (
          <TemplatePlace label={PLACE_LABELS[id] ?? id} className={span ? "max-w-[220px]" : undefined} />
        ) : (
          <span className="block h-3 border-b border-border-strong" />
        )}
      </div>
    );
  }

  const style = styles[id];
  const value = values[id] ?? "";
  const fit = style?.fit;
  const textStyle: CSSProperties = {
    // Names start regular (Ask AI can make them bold); other values are bold.
    fontWeight: (style?.bold ?? id !== "name") ? 700 : 400,
    fontStyle: style?.italic ? "italic" : undefined,
    ...textLook(style),
    fontSize: fit ? 9.5 : sizeFor(style, 11),
    textAlign: style?.align,
    whiteSpace: fit ? "normal" : undefined,
    display: fit || style?.align ? "block" : undefined,
  };

  if (editing === id) {
    return (
      <div className={cn(cell, "whitespace-normal")}>
        {editToolbar}
        <EditableValue
          value={value}
          style={textStyle}
          onCommit={(v) => onEditCommit?.(id, v)}
          onCancel={() => onEditCancel?.()}
        />
      </div>
    );
  }

  const isIssue = highlight === id;
  const content = value ? value : isIssue ? <span className="inline-block w-24">&nbsp;</span> : null;
  const inner = (
    <b style={{ ...textStyle, ...(isIssue ? { ...ISSUE_STYLE, display: fit ? "block" : "inline-block" } : null) }}>
      {content}
    </b>
  );
  return (
    <div className={cell}>
      {onPlaceClick ? (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Edit ${PLACE_LABELS[id] ?? id}: ${value || "empty"}`}
          className="cursor-text rounded-[3px] outline-offset-2 hover:bg-cobalt-subtle/70"
          onClick={() => onPlaceClick(id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onPlaceClick(id);
            }
          }}
        >
          {inner}
        </span>
      ) : (
        inner
      )}
    </div>
  );
}

function EditableValue({
  value,
  style,
  onCommit,
  onCancel,
}: {
  value: string;
  style: CSSProperties;
  onCommit: (v: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, []);
  // Focus left the formatting toolbar for somewhere else: same as leaving the text.
  const latest = useRef({ value, onCommit });
  useEffect(() => {
    latest.current = { value, onCommit };
  });
  useEffect(() => {
    const leave = () => {
      const next = ref.current?.textContent ?? "";
      if (next !== latest.current.value) latest.current.onCommit(next);
    };
    document.addEventListener(EDIT_LEAVE, leave);
    return () => document.removeEventListener(EDIT_LEAVE, leave);
  }, []);
  return (
    <b
      ref={ref}
      role="textbox"
      aria-label="Edit value"
      {...{ [EDIT_TEXT]: "" }}
      contentEditable
      suppressContentEditableWarning
      className="-mx-[3px] max-w-[calc(100%+6px)] min-w-6 rounded-[3px] bg-cobalt-subtle px-[3px] align-top whitespace-normal shadow-[0_0_0_2px_var(--cobalt)] outline-none"
      style={{ ...style, display: style.textAlign ? "block" : "inline-block", whiteSpace: "normal" }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          onCommit(e.currentTarget.textContent ?? "");
        } else if (isToolbarKey(e)) {
          e.preventDefault();
          focusEditTools();
        }
      }}
      onBlur={(e) => {
        // On to the formatting toolbar: still editing.
        if (inEditTools(e.relatedTarget)) return;
        const next = e.currentTarget.textContent ?? "";
        if (next !== value) onCommit(next);
      }}
    >
      {value}
    </b>
  );
}

/** Renders the page at `scale` (1 = 540px wide) inside a box of the scaled size. */
export function ScaledPage({ scale, children, className }: { scale: number; children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: PAGE_W * scale, height: PAGE_H * scale }}>
      <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

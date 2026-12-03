import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  History,
  LayoutGrid,
  Redo2,
  Search,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { StepId } from "@/lib/project/types";
import { AppFrame } from "./app-frame";
import { StepBar } from "./step-bar";

/** A shimmering placeholder block. */
export function Skel({
  className = "",
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return <span aria-hidden className={`df-skel ${className}`} style={style} />;
}

/**
 * A project step while its data streams in: the real header (logo, "All
 * projects") and step bar, with placeholders where the project's own content
 * goes. Same layout as the step, so nothing jumps when it arrives.
 */
export function StepSkeleton({ step }: { step: StepId }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading project"
      data-testid="step-skeleton"
      className="contents"
    >
      <AppFrame>
        <div className="flex shrink-0 flex-col">
          <header className="box-border flex h-[68px] items-center gap-3 border-b border-border bg-white px-8">
            <Link
              href="/projects"
              className="flex items-center gap-3 rounded-sm no-underline"
              aria-label="Docfit home"
            >
              <span className="df-logo" aria-hidden />
              <strong className="text-[18px] leading-[26px] font-bold tracking-[-0.01em] text-navy">
                Docfit
              </strong>
            </Link>
            <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-2 text-[14px] leading-5"
            >
              <Link
                href="/projects"
                className="-ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 font-medium text-text-2 no-underline hover:bg-cloud hover:text-navy"
              >
                <LayoutGrid size={15} strokeWidth={2} aria-hidden />
                All projects
              </Link>
              <ChevronRight
                size={14}
                strokeWidth={2}
                className="shrink-0 text-text-muted"
                aria-hidden
              />
              <Skel className="h-4 w-40" />
            </nav>
            <span className="flex-1" />
            {step === "review" && <ReviewTools />}
            <Skel className="size-10 !rounded-full" />
          </header>
          <StepBar current={step} />
        </div>
        <div className="df-dots relative min-h-0 flex-1 overflow-hidden">
          {BODIES[step]}
        </div>
        <FooterSkeleton step={step} />
      </AppFrame>
    </div>
  );
}

/** Main button widths per step (the real labels: Continue, Looks good, continue, Download). */
const PRIMARY_W: Record<StepId, number> = {
  spreadsheet: 108,
  template: 108,
  match: 217,
  review: 132,
  export: 132,
};

/** Footer as the step has it: "Previous" from step 2 on, the match counts on Match, and the main button. */
function FooterSkeleton({ step }: { step: StepId }) {
  return (
    <footer
      aria-hidden
      className="box-border flex h-[88px] shrink-0 items-center justify-between gap-4 border-t border-border bg-white px-8"
    >
      {step === "match" ? (
        <span className="flex items-center gap-5">
          <Skel className="h-4 w-[100px]" />
          <Skel className="h-4 w-[88px]" />
        </span>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-3">
        {step !== "spreadsheet" && (
          <Skel className="h-12 w-[124px] !rounded-[14px]" />
        )}
        <Skel
          className="h-12 !rounded-[14px]"
          style={{ width: PRIMARY_W[step] }}
        />
      </div>
    </footer>
  );
}

/** Undo, redo and history (inactive until the project loads), then where "Saved" goes. */
function ReviewTools() {
  return (
    <>
      {[Undo2, Redo2, History].map((Icon, i) => (
        <span
          key={i}
          aria-hidden
          className="inline-flex size-10 items-center justify-center text-text-disabled"
        >
          <Icon size={20} strokeWidth={1.8} />
        </span>
      ))}
      <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
      <Skel className="h-4 w-[74px]" />
    </>
  );
}

function UploadBody({ sample = false }: { sample?: boolean }) {
  return (
    <div className="df-wrap max-w-[820px]">
      {/* Same box as .df-head: 40px title line, gap, one 26px lead line. */}
      <div className="flex w-full flex-col items-center gap-2.5">
        <span className="flex h-10 items-center">
          <Skel className="h-8 w-[360px]" />
        </span>
        <span className="flex h-[26px] w-full items-center justify-center">
          <Skel className="h-[18px] w-[540px] max-w-full" />
        </span>
      </div>
      <div className="df-skel--card flex min-h-[374px] w-full flex-col items-center justify-center gap-4">
        <Skel className="size-16 !rounded-2xl" />
        <Skel className="h-6 w-72" />
        <Skel className="h-4 w-48" />
        <Skel className="mt-2 h-11 w-36 !rounded-[12px]" />
      </div>
      {sample && (
        <div className="df-skel--card flex h-[86px] w-full items-center gap-4 px-6">
          <Skel className="size-10 !rounded-xl" />
          <span className="flex flex-1 flex-col gap-2">
            <Skel className="h-4 w-36" />
            <Skel className="h-3.5 w-[380px] max-w-full" />
          </span>
          <Skel className="h-12 w-[124px] !rounded-[12px]" />
        </div>
      )}
    </div>
  );
}

const MATCH_GRID =
  "grid grid-cols-[minmax(0,1fr)_32px_minmax(0,1.4fr)_40px] gap-3";

/** Same box as the "Review what we found" table: heading, table header, rows of place ← column. */
function MatchBody() {
  const labels = [128, 152, 176, 120, 96, 84, 116, 140];
  return (
    <div className="mx-auto box-border flex max-w-[1000px] flex-col gap-6 px-8 pt-12 pb-16">
      <div className="flex flex-col items-center gap-2">
        <span className="flex h-10 items-center">
          <Skel className="h-8 w-[334px]" />
        </span>
        <span className="flex h-[26px] w-full items-center justify-center">
          <Skel className="h-[18px] w-[640px] max-w-full" />
        </span>
      </div>
      <div className="flex flex-col rounded-xl border border-border bg-white shadow-xs">
        <div
          className={`${MATCH_GRID} border-b border-border px-5 py-3 text-[13px] leading-[18px] font-semibold text-text-2`}
        >
          <span>From your template</span>
          <span />
          <span>From your spreadsheet</span>
          <span />
        </div>
        {labels.map((w, i) => (
          <div
            key={i}
            className={`${MATCH_GRID} items-center border-b border-border px-5 py-3`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Skel className="size-6 shrink-0 !rounded-full" />
              <Skel className="h-3.5" style={{ width: w }} />
            </span>
            <ArrowLeft
              size={18}
              strokeWidth={1.8}
              className="text-text-disabled"
              aria-hidden
            />
            <span className="box-border flex h-10 items-center rounded-[10px] border border-border-input bg-white px-3">
              <Skel className="h-3.5" style={{ width: w * 0.9 }} />
            </span>
            <span className="flex justify-center">
              <Skel className="size-5 !rounded-md" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Same box as Review: pages list on the left, the issue bar, the page and its page/zoom controls. */
function ReviewBody() {
  return (
    <div className="absolute inset-0 flex">
      <div className="box-border flex min-h-0 w-[264px] shrink-0 flex-col gap-3 border-r border-border bg-white px-[18px] pt-[18px]">
        <div className="flex items-baseline justify-between">
          <strong className="text-[14px] leading-5 font-bold">Pages</strong>
          <Skel className="h-3 w-12" />
        </div>
        <span className="box-border flex h-10 items-center gap-2 rounded-md border border-border-input bg-white px-3 text-[14px] text-text-muted">
          <Search size={16} strokeWidth={2} aria-hidden />
          Go to page
        </span>
        <div className="-mx-[18px] flex min-h-0 flex-1 flex-col gap-1 overflow-hidden pr-2 pl-3">
          {[0, 1].map((i) => (
            <div key={i} className="shrink-0 pt-2.5 pr-2.5 pb-1">
              <div className="flex items-start gap-2">
                <span className="w-6 shrink-0 text-center text-[12px] leading-4 font-medium text-text-2">
                  {i + 1}
                </span>
                <span className="box-border flex aspect-[210/297] min-w-0 flex-1 flex-col gap-1.5 rounded-sm bg-white px-3 py-4 shadow-[0_0_0_1px_var(--border)]">
                  <Skel className="mb-1.5 h-2 w-1/2 self-center" />
                  {[92, 84, 88, 70, 80, 60].map((w, j) => (
                    <Skel
                      key={j}
                      className="h-1.5"
                      style={{ width: `${w}%` }}
                    />
                  ))}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 justify-center px-6 pt-5 pb-4">
          <div className="box-border flex w-[540px] max-w-full items-center gap-3.5 rounded-xl border border-border bg-white px-3.5 py-3 shadow-xs">
            <Skel className="size-8 shrink-0 !rounded-full" />
            <Skel className="h-4 w-[220px]" />
            <span className="flex-1" />
            <span className="flex items-center gap-3">
              <span className="inline-flex size-10 items-center justify-center rounded-[10px] border border-border-strong text-text-disabled">
                <ChevronLeft size={18} strokeWidth={2} aria-hidden />
              </span>
              <Skel className="h-3.5 w-11" />
              <span className="inline-flex size-10 items-center justify-center rounded-[10px] border border-border-strong text-text-disabled">
                <ChevronRight size={18} strokeWidth={2} aria-hidden />
              </span>
            </span>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden px-6">
          <div className="mx-auto box-border flex aspect-[210/297] w-[540px] max-w-full flex-col gap-3 bg-white px-12 py-12 shadow-m">
            <Skel className="h-5 w-1/2 self-center" />
            <Skel className="mb-4 h-3 w-2/3 self-center" />
            {[100, 96, 100, 92, 100, 88, 100, 94].map((w, j) => (
              <Skel key={j} className="h-3.5" style={{ width: `${w}%` }} />
            ))}
            <Skel className="mt-4 h-3 w-full" />
            <Skel className="h-3 w-11/12" />
            <Skel className="h-3 w-4/5" />
          </div>
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute right-0 bottom-0 left-0 h-[150px]"
          style={{
            background: "linear-gradient(var(--fade), var(--canvas) 80%)",
          }}
        />
        <div
          aria-hidden
          className="absolute bottom-[26px] left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-white p-1 text-text-disabled shadow-m"
        >
          <span className="inline-flex size-8 items-center justify-center">
            <ChevronLeft size={16} strokeWidth={2} />
          </span>
          <Skel className="h-3.5 w-[74px]" />
          <span className="inline-flex size-8 items-center justify-center">
            <ChevronRight size={16} strokeWidth={2} />
          </span>
          <span className="mx-1 h-[18px] w-px bg-border" />
          <span className="inline-flex size-8 items-center justify-center">
            <ZoomOut size={16} strokeWidth={2} />
          </span>
          <Skel className="h-3.5 w-9" />
          <span className="inline-flex size-8 items-center justify-center">
            <ZoomIn size={16} strokeWidth={2} />
          </span>
        </div>
        <Skel className="absolute right-6 bottom-5 h-[52px] w-[118px] !rounded-full" />
      </div>
    </div>
  );
}

const BODIES: Record<StepId, ReactNode> = {
  spreadsheet: <UploadBody sample />,
  template: <UploadBody />,
  match: <MatchBody />,
  review: <ReviewBody />,
  export: <ReviewBody />,
};

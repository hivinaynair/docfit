import type { CSSProperties, ReactNode } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  History,
  Redo2,
  Search,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { StepId } from "@/lib/project/types";
import { AppBar } from "./app-bar";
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
          <AppBar account={<Skel className="size-8 !rounded-full" />} />
          {step !== "review" && step !== "export" && <StepBar current={step} />}
        </div>
        <div className="df-dots relative min-h-0 flex-1 overflow-hidden">
          {BODIES[step]}
        </div>
        <FooterSkeleton step={step} />
      </AppFrame>
    </div>
  );
}

/** Main button widths per step (the real labels: Continue, Looks good, continue, Export). */
const PRIMARY_W: Record<StepId, number> = {
  spreadsheet: 120,
  template: 120,
  match: 190,
  review: 110,
  export: 110,
};

/** Footer as the step has it: undo/redo on Review, the counts on Match, then Back and the main button. */
function FooterSkeleton({ step }: { step: StepId }) {
  const review = step === "review" || step === "export";
  return (
    <footer
      aria-hidden
      className="box-border flex h-16 shrink-0 items-center justify-between gap-4 border-t border-border bg-white px-6"
    >
      {review ? (
        <ReviewTools />
      ) : step === "match" ? (
        <span className="flex items-center gap-5">
          <Skel className="h-4 w-[88px]" />
          <Skel className="h-4 w-[72px]" />
        </span>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-3">
        {review && <Skel className="h-4 w-[92px]" />}
        {step !== "spreadsheet" && <Skel className="h-12 w-[92px] !rounded-[14px]" />}
        <Skel className="h-12 !rounded-[14px]" style={{ width: PRIMARY_W[step] }} />
      </div>
    </footer>
  );
}

/** Undo, redo and history, inactive until the project loads. */
function ReviewTools() {
  return (
    <span className="flex flex-1 items-center gap-1">
      {[Undo2, Redo2, History].map((Icon, i) => (
        <span key={i} aria-hidden className="inline-flex size-9 items-center justify-center text-text-disabled">
          <Icon size={18} strokeWidth={1.8} />
        </span>
      ))}
    </span>
  );
}

/** Same box as .df-head: a 30px title line, gap, a 20px lead line. */
function HeadSkeleton({ title, lead }: { title: number; lead: number }) {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <span className="flex h-[30px] items-center">
        <Skel className="h-6" style={{ width: title }} />
      </span>
      <span className="flex h-5 items-center">
        <Skel className="h-3.5 max-w-full" style={{ width: lead }} />
      </span>
    </div>
  );
}

function UploadBody({ sample = false }: { sample?: boolean }) {
  return (
    <div className="df-wrap">
      <HeadSkeleton title={170} lead={440} />
      <div className="df-skel--card flex min-h-[320px] w-full flex-col items-center justify-center gap-[18px]">
        <Skel className="h-[87px] w-[110px] !rounded-2xl" />
        <span className="flex flex-col items-center gap-2">
          <Skel className="h-5 w-64" />
          <Skel className="h-3.5 w-44" />
        </span>
        <Skel className="h-12 w-40 !rounded-[14px]" />
      </div>
      {sample && (
        <div className="df-skel--card flex h-[66px] w-full items-center gap-4 px-4">
          <Skel className="size-9 !rounded-xl" />
          <span className="flex flex-1 flex-col gap-2">
            <Skel className="h-3.5 w-36" />
            <Skel className="h-3 w-[300px] max-w-full" />
          </span>
          <Skel className="h-10 w-[110px] !rounded-[12px]" />
        </div>
      )}
      <span className="flex justify-center">
        <Skel className="h-3.5 w-36" />
      </span>
    </div>
  );
}

const MATCH_GRID = "grid grid-cols-[minmax(0,1fr)_24px_minmax(0,1.4fr)_32px] gap-3";

/** Same box as the match table: heading, table header, rows of place ← column. */
function MatchBody() {
  const labels = [128, 112, 96, 64, 56, 84, 116, 120];
  return (
    <div className="df-wrap !max-w-[880px]">
      <HeadSkeleton title={150} lead={420} />
      <div className="df-card flex flex-col overflow-hidden">
        <div className={`${MATCH_GRID} border-b border-border px-5 py-3 text-[13px] leading-[18px] text-text-muted`}>
          <span>In your template</span>
          <span />
          <span>From your spreadsheet</span>
          <span />
        </div>
        {labels.map((w, i) => (
          <div key={i} className={`${MATCH_GRID} min-h-12 items-center border-b border-border px-5 py-1.5 last:border-b-0`}>
            <Skel className="h-3.5" style={{ width: w }} />
            <ArrowLeft size={16} strokeWidth={1.8} className="text-text-disabled" aria-hidden />
            <span className="box-border flex h-9 items-center rounded-[10px] border border-border-input bg-white px-3">
              <Skel className="h-3" style={{ width: w * 0.9 }} />
            </span>
            <span className="flex justify-center">
              <Skel className="size-4 !rounded-md" />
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
        <div className="flex shrink-0 justify-center px-6 pt-3 pb-3">
          <div className="box-border flex w-[520px] max-w-full items-center gap-3.5 rounded-xl border border-border bg-white px-3 py-2.5 shadow-xs">
            <Skel className="size-6 shrink-0 !rounded-full" />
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
        <Skel className="absolute right-6 bottom-5 h-11 w-[104px] !rounded-full" />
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

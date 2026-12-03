import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, LayoutGrid } from "lucide-react";
import type { StepId } from "@/lib/project/types";
import { AppFrame } from "./app-frame";
import { StepBar } from "./step-bar";

/** A shimmering placeholder block. */
export function Skel({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={`df-skel ${className}`} style={style} />;
}

/**
 * A project step while its data streams in: the real header (logo, "All
 * projects") and step bar, with placeholders where the project's own content
 * goes. Same layout as the step, so nothing jumps when it arrives.
 */
export function StepSkeleton({ step }: { step: StepId }) {
  return (
    <div aria-busy="true" aria-label="Loading project" data-testid="step-skeleton" className="contents">
      <AppFrame>
        <div className="flex shrink-0 flex-col">
          <header className="box-border flex h-[68px] items-center gap-3 border-b border-border bg-white px-8">
            <Link href="/projects" className="flex items-center gap-3 rounded-sm no-underline" aria-label="Docfit home">
              <span className="df-logo" aria-hidden />
              <strong className="text-[18px] leading-[26px] font-bold tracking-[-0.01em] text-navy">Docfit</strong>
            </Link>
            <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[14px] leading-5">
              <Link
                href="/projects"
                className="-ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 font-medium text-text-2 no-underline hover:bg-cloud hover:text-navy"
              >
                <LayoutGrid size={15} strokeWidth={2} aria-hidden />
                All projects
              </Link>
              <ChevronRight size={14} strokeWidth={2} className="shrink-0 text-text-muted" aria-hidden />
              <Skel className="h-4 w-40" />
            </nav>
            <span className="flex-1" />
            <Skel className="size-9 !rounded-full" />
          </header>
          <StepBar current={step} />
        </div>
        <div className="df-dots relative min-h-0 flex-1 overflow-hidden">{BODIES[step]}</div>
        {step !== "review" && <FooterSkeleton previous={step !== "spreadsheet"} status={step === "match"} />}
      </AppFrame>
    </div>
  );
}

/** Footer as the step has it: "Previous" from step 2 on, a status line on Match, and the main button. */
function FooterSkeleton({ previous, status }: { previous: boolean; status: boolean }) {
  return (
    <footer aria-hidden className="box-border flex h-[88px] shrink-0 items-center justify-between gap-4 border-t border-border bg-white px-8">
      {status ? <Skel className="h-4 w-56" /> : <span />}
      <div className="flex items-center gap-3">
        {previous && <Skel className="h-11 w-[112px] !rounded-[12px]" />}
        <Skel className="h-11 w-[108px] !rounded-[12px]" />
      </div>
    </footer>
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

function MatchBody() {
  return (
    <div className="mx-auto box-border flex max-w-[1080px] flex-col gap-3 px-8 pt-10">
      <div className="mb-3 flex flex-col items-center gap-3">
        <Skel className="h-9 w-[420px]" />
        <Skel className="h-5 w-[520px] max-w-full" />
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="df-skel--card flex h-[68px] items-center gap-6 px-5">
          <Skel className="h-4 w-40" />
          <Skel className="h-4 w-6" />
          <Skel className="h-9 flex-1 !rounded-[10px]" />
          <Skel className="h-4 w-28" />
        </div>
      ))}
    </div>
  );
}

function ReviewBody() {
  return (
    <div className="absolute inset-0 flex">
      <div className="box-border flex w-[264px] shrink-0 flex-col gap-4 border-r border-border bg-white px-[18px] pt-[18px]">
        <Skel className="h-5 w-24" />
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skel className="aspect-[1/1.414] w-full !rounded-[6px]" />
            <Skel className="h-3.5 w-32" />
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-center gap-5 px-6 pt-5">
        <Skel className="h-[60px] w-[540px] max-w-full !rounded-[14px]" />
        <div className="df-skel--card flex aspect-[1/1.414] w-[560px] max-w-full flex-col gap-4 !rounded-[4px] p-12">
          <Skel className="h-6 w-1/2 self-center" />
          <Skel className="mt-6 h-4 w-full" />
          <Skel className="h-4 w-11/12" />
          <Skel className="h-4 w-4/5" />
          <Skel className="mt-6 h-4 w-2/3" />
          <Skel className="h-4 w-3/4" />
        </div>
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

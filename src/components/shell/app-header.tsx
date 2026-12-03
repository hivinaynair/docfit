"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, LayoutGrid } from "lucide-react";
import { useProject, useProjectNav } from "@/lib/project/context";
import type { StepId } from "@/lib/project/types";
import { AccountMenu } from "./account-menu";
import { StepBar } from "./step-bar";

/**
 * App header (mapping board): logo · breadcrumb "All projects › <name>" ·
 * optional tools · account menu, then the step bar.
 */
export function AppHeader({
  step,
  tools,
}: {
  step: StepId;
  /** Extra controls before the account area (review: undo/redo/history). */
  tools?: ReactNode;
}) {
  const name = useProject((s) => s.project.name);
  const user = useProject((s) => s.user);
  const nav = useProjectNav();

  return (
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
          <strong className="truncate font-semibold text-navy" aria-current="page">
            {name}
          </strong>
        </nav>
        <span className="flex-1" />
        {tools}
        {user && <AccountMenu user={user} />}
      </header>
      <StepBar current={step} hrefFor={nav.hrefFor} onStep={nav.goTo} />
    </div>
  );
}

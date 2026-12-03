"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProject, useProjectNav } from "@/lib/project/context";
import type { StepId } from "@/lib/project/types";
import { StepBar } from "./step-bar";

/**
 * App header (mapping board): logo · breadcrumb "Projects › <name>" ·
 * optional tools · "Sign in" for guests or avatar initials, then the step bar.
 */
export function AppHeader({
  step,
  tools,
  onLeave,
}: {
  step: StepId;
  /** Extra controls before the account area (review: undo/redo/history). */
  tools?: ReactNode;
  /** Intercept leaving the project (guest in Review). Return true to block. */
  onLeave?: (href: string) => boolean;
}) {
  const name = useProject((s) => s.project.name);
  const user = useProject((s) => s.user);
  const signIn = useProject((s) => s.signIn);
  const nav = useProjectNav();

  const leave = (href: string) => (e: React.MouseEvent) => {
    if (onLeave?.(href)) e.preventDefault();
  };

  return (
    <div className="flex shrink-0 flex-col">
      <header className="box-border flex h-[68px] items-center gap-3 border-b border-border bg-white px-8">
        <Link href="/" onClick={leave("/")} className="flex items-center gap-3 rounded-sm no-underline" aria-label="Docfit home">
          <span className="df-logo" aria-hidden />
          <strong className="text-[18px] leading-[26px] font-bold tracking-[-0.01em] text-navy">Docfit</strong>
        </Link>
        <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[14px] leading-5">
          <Link href="/" onClick={leave("/")} className="font-normal text-text-2 no-underline hover:underline">
            Projects
          </Link>
          <ChevronRight size={14} strokeWidth={2} className="shrink-0 text-text-muted" aria-hidden />
          <strong className="truncate font-semibold text-navy" aria-current="page">
            {name}
          </strong>
        </nav>
        <span className="flex-1" />
        {tools}
        {user ? (
          <span className="df-avatar" role="img" aria-label={`Your account: ${user.name}`}>
            {user.initials}
          </span>
        ) : (
          <Button variant="secondary" onClick={signIn}>
            Sign in
          </Button>
        )}
      </header>
      <StepBar current={step} hrefFor={nav.hrefFor} onStep={nav.goTo} />
    </div>
  );
}

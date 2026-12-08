import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The 64px bar at the top of every app screen: the Docfit logo (back to the
 * project list) on the left, the account on the right.
 */
export function AppBar({ account, children }: { account?: ReactNode; children?: ReactNode }) {
  return (
    <header className="box-border flex h-16 shrink-0 items-center gap-3 border-b border-border bg-white px-6">
      <Link
        href="/projects"
        className="flex items-center gap-2.5 rounded-sm no-underline"
        aria-label="Docfit: all projects"
        title="All projects"
      >
        <span className="df-logo !size-7" aria-hidden />
        <strong className="text-[16px] leading-6 font-bold tracking-[-0.01em] text-navy">Docfit</strong>
      </Link>
      <span className="flex-1" />
      {children}
      {account}
    </header>
  );
}

import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Skel } from "@/components/shell/step-skeleton";
import { Button } from "@/components/ui/button";

/**
 * The projects page around its list: header, title and "New project". Needs no
 * data, so it renders at once; `account` and `children` stream in.
 */
export function ProjectsFrame({ account, children }: { account: ReactNode; children: ReactNode }) {
  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]">
      <div className="df-app">
        <header className="box-border flex h-[68px] shrink-0 items-center gap-3 border-b border-border bg-white px-8">
          <Link href="/projects" className="flex items-center gap-3 rounded-sm no-underline" aria-label="Docfit home">
            <span className="df-logo" aria-hidden />
            <strong className="text-[18px] leading-[26px] font-bold tracking-[-0.01em] text-navy">Docfit</strong>
          </Link>
          <span aria-hidden className="mx-1 h-[22px] w-px bg-border" />
          <strong className="text-[14px] leading-5 font-semibold text-navy" aria-current="page">
            Projects
          </strong>
          <span className="flex-1" />
          {account}
        </header>
        <div className="df-dots df-scroll min-h-0 flex-1 overflow-y-auto">
          <main className="mx-auto box-border flex max-w-[880px] flex-col gap-6 px-8 pt-10 pb-16">
            <div className="flex items-end justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h1 className="m-0 text-[28px] leading-9 font-bold text-navy">Your projects</h1>
                <p className="m-0 text-[15px] leading-6 text-text-2">
                  Projects are kept for 30 days after you last open them, then deleted with their files.
                </p>
              </div>
              <Button variant="primary" asChild>
                <Link href="/new">
                  <Plus size={18} strokeWidth={2} aria-hidden />
                  New project
                </Link>
              </Button>
            </div>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

/** The list while it loads: rows shaped like the real ones. */
export function ProjectsSkeleton() {
  return (
    <ul aria-busy="true" aria-label="Loading projects" data-testid="projects-skeleton" className="m-0 flex list-none flex-col gap-2.5 p-0">
      {[0.62, 0.48, 0.55].map((w, i) => (
        <li key={i} className="flex items-center gap-4 rounded-xl border border-border bg-white px-5 py-4 shadow-xs">
          <Skel className="size-10 !rounded-lg" />
          <span className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
            <Skel className="h-4" style={{ width: `${w * 100}%` }} />
            <Skel className="h-3 w-[58%]" />
          </span>
          <Skel className="size-9 !rounded-lg" />
        </li>
      ))}
    </ul>
  );
}

/** Where the account menu goes, until the user streams in. */
export function AccountSkeleton() {
  return <Skel className="size-10 !rounded-full" />;
}
